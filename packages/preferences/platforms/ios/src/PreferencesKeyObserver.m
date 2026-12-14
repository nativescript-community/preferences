#import "PreferencesKeyObserver.h"
#import <objc/runtime.h>

static void (^sHandler)(NSString *key) = nil;
static NSString *const kDepthKey = @"PreferencesKeyObserverDepth";

static void (^currentHandler(void))(NSString *) {
    @synchronized([PreferencesKeyObserver class]) {
        return sHandler;
    }
}

// Runs `write`, then reports `key` if the stored value changed. Setters call each other
// (setBool: may end in setObject:), so only the outermost call of a thread reports.
static void tracked(NSUserDefaults *defaults, NSString *key, void (^write)(void)) {
    void (^handler)(NSString *) = currentHandler();
    NSMutableDictionary *threadDictionary = [NSThread currentThread].threadDictionary;
    NSInteger depth = [threadDictionary[kDepthKey] integerValue];
    if (!handler || depth > 0 || key == nil || defaults != [NSUserDefaults standardUserDefaults]) {
        write();
        return;
    }
    id before = [defaults objectForKey:key];
    threadDictionary[kDepthKey] = @(depth + 1);
    write();
    threadDictionary[kDepthKey] = @(depth);
    id after = [defaults objectForKey:key];
    if (before != after && ![before isEqual:after]) {
        dispatch_async(dispatch_get_main_queue(), ^{
            handler(key);
        });
    }
}

static void observe(SEL selector, id (^wrap)(IMP original)) {
    Method method = class_getInstanceMethod([NSUserDefaults class], selector);
    if (!method) {
        return;
    }
    method_setImplementation(method, imp_implementationWithBlock(wrap(method_getImplementation(method))));
}

#define OBSERVE_SETTER(SELECTOR, TYPE)                                                                  \
    observe(SELECTOR, ^id(IMP original) {                                                               \
        return ^(NSUserDefaults *defaults, TYPE value, NSString *key) {                                 \
            tracked(defaults, key, ^{                                                                   \
                ((void (*)(id, SEL, TYPE, NSString *))original)(defaults, SELECTOR, value, key);       \
            });                                                                                         \
        };                                                                                              \
    })

@implementation PreferencesKeyObserver

+ (void)startObservingWithHandler:(void (^)(NSString *key))handler {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        OBSERVE_SETTER(@selector(setObject:forKey:), id);
        OBSERVE_SETTER(@selector(setInteger:forKey:), NSInteger);
        OBSERVE_SETTER(@selector(setFloat:forKey:), float);
        OBSERVE_SETTER(@selector(setDouble:forKey:), double);
        OBSERVE_SETTER(@selector(setBool:forKey:), BOOL);
        OBSERVE_SETTER(@selector(setURL:forKey:), NSURL *);
        observe(@selector(removeObjectForKey:), ^id(IMP original) {
            return ^(NSUserDefaults *defaults, NSString *key) {
                tracked(defaults, key, ^{
                    ((void (*)(id, SEL, NSString *))original)(defaults, @selector(removeObjectForKey:), key);
                });
            };
        });
    });
    @synchronized(self) {
        sHandler = [handler copy];
    }
}

+ (void)stopObserving {
    @synchronized(self) {
        sHandler = nil;
    }
}

@end

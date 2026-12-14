#import <Foundation/Foundation.h>

/// Reports the key of every change made to the standard NSUserDefaults of the process, whoever
/// writes it (this plugin, ApplicationSettings, a third party library).
/// NSUserDefaultsDidChangeNotification carries no key, so the write methods are observed instead.
@interface PreferencesKeyObserver : NSObject

/// Calls `handler` on the main queue with the key of each write that changed the stored value.
/// Replaces the previous handler.
+ (void)startObservingWithHandler:(void (^)(NSString *key))handler;
+ (void)stopObserving;

@end

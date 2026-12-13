import { Common } from './index.common';
import { Application } from '@nativescript/core';

declare let UIApplicationOpenSettingsURLString: any;

@NativeClass
class ObserverClass extends NSObject {
    owner: Preferences;
    // NOTE: Refactor this - use Typescript property instead of strings....
    observeValueForKeyPathOfObjectChangeContext(path: string) {
        const owner = this.owner;
        if (owner) {
            owner.notify({
                eventName: 'key:' + path,
                object: owner
            });
        }
    }
}

export class Preferences extends Common {
    userDefaults = NSUserDefaults.standardUserDefaults;
    private mNativeObservers: { [k: string]: NSObject } = {};
    // only kept while 'change' has listeners, to find which keys changed
    private mSnapshot: NSDictionary<string, any> = null;
    constructor() {
        super();
        this.registerDefaultsFromSettingsBundle();
        Application.ios.addNotificationObserver(NSUserDefaultsDidChangeNotification, () => this.notifyChangedKeys());
    }

    // NSUserDefaultsDidChangeNotification carries no key: diff with the last snapshot, like Android's 'change' event
    private notifyChangedKeys() {
        const previous = this.mSnapshot;
        if (!previous) {
            return;
        }
        const current = this.userDefaults.dictionaryRepresentation();
        this.mSnapshot = current;
        const changedKeys: string[] = [];
        const currentKeys = current.allKeys;
        for (let index = 0; index < currentKeys.count; index++) {
            const key = currentKeys.objectAtIndex(index);
            if (!Preferences.isSameValue(previous.objectForKey(key), current.objectForKey(key))) {
                changedKeys.push(key);
            }
        }
        const previousKeys = previous.allKeys;
        for (let index = 0; index < previousKeys.count; index++) {
            const key = previousKeys.objectAtIndex(index);
            if (current.objectForKey(key) == null) {
                changedKeys.push(key);
            }
        }
        for (const key of changedKeys) {
            this.notify({
                eventName: 'change',
                object: this,
                key
            });
        }
    }

    // the runtime hands back strings, numbers and booleans as JS primitives and collections as JS arrays/objects
    private static isSameValue(previous: any, current: any) {
        return previous === current || (previous != null && typeof current === 'object' && JSON.stringify(previous) === JSON.stringify(current));
    }
    public setValue(key: string, value: any) {
        this.userDefaults.setValueForKey(value, key);
    }

    public getValue(key: string): any {
        const standardUserDefaults = NSUserDefaults.standardUserDefaults;
        const us = standardUserDefaults.objectForKey(key);
        if (us == null) {
            this.registerDefaultsFromSettingsBundle();
        }

        return this.userDefaults.objectForKey(key);
    }

    onListenerAdded(eventName: string, count: number): void {
        if (eventName === 'change' && count === 1) {
            this.mSnapshot = this.userDefaults.dictionaryRepresentation();
        }
        if (eventName.startsWith('key:') && count === 1) {
            const key = eventName.replace('key:', '');
            if (!this.mNativeObservers[key]) {
                this.mNativeObservers[key] = ObserverClass.alloc().init();
                this.mNativeObservers[key]['owner'] = this;
            }
            this.userDefaults.addObserverForKeyPathOptionsContext(this.mNativeObservers[key], key, NSKeyValueObservingOptions.New, null);
        }
    }
    onListenerRemoved(eventName: string, count: number): void {
        if (eventName === 'change' && count === 0) {
            this.mSnapshot = null;
        }
        if (eventName.startsWith('key:') && count === 0) {
            const key = eventName.replace('key:', '');
            if (this.mNativeObservers[key]) {
                this.userDefaults.removeObserverForKeyPath(this.mNativeObservers[key], key);
                this.mNativeObservers[key] = null;
                delete this.mNativeObservers[key];
            }
        }
    }

    public openSettings() {
        UIApplication.sharedApplication.openURL(NSURL.URLWithString(UIApplicationOpenSettingsURLString));
    }

    public clear() {}

    registered = false;
    //https://stackoverflow.com/questions/6291477/how-to-retrieve-values-from-settings-bundle-in-objective-c
    private registerDefaultsFromSettingsBundle() {
        if (this.registered) {
            return;
        }
        this.registered = true;
        const settingsPath = NSBundle.mainBundle.pathForResourceOfType('Settings', 'bundle');
        if (!settingsPath) {
            return;
        }
        const settingsBundle: NSString = NSString.stringWithString(settingsPath);
        const rootPath = settingsBundle.stringByAppendingPathComponent('Root.plist');

        const settings = NSDictionary.dictionaryWithContentsOfFile(rootPath);
        const preferences = settings.objectForKey('PreferenceSpecifiers');
        const prefs: number = (preferences as any).count;
        const defaultsToRegister = NSMutableDictionary.alloc().initWithCapacity(prefs);

        for (let i = 0; i < prefs; i++) {
            const prefSpecification = (preferences as any).objectAtIndex(i);
            const key = prefSpecification.objectForKey('Key');
            if (key) {
                defaultsToRegister.setObjectForKey('', key);
            }
        }

        this.userDefaults.registerDefaults(defaultsToRegister as any);
        this.userDefaults.synchronize();
    }
}

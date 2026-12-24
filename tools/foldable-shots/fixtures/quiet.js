/** An object whose missing methods answer with `empty(name)` instead of throwing. */
export function quiet(known, empty = () => null) {
    return new Proxy(known, {
        get(target, key) {
            if (key in target || typeof key === "symbol" || key === "toJSON" || key === "then") {
                return target[key];
            }
            return () => empty(key);
        }
    });
}

/** 共用 React/DOM 桩；验证控制器和 vnode，不模拟浏览器布局与图片解码。 */
export function createBrowserStubs() {
  const ReactStub = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat() } }),
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useEffect() {},
    useRef: (current) => ({ current }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  };
  function makeElement(tag) {
    const classes = new Set();
    return {
      tagName: tag, dataset: {}, attributes: {}, children: [], parentNode: null, textContent: "",
      style: {
        props: {},
        setProperty(key, value) { this.props[key] = value; },
        getPropertyValue(key) { return this.props[key] ?? ""; },
        removeProperty(key) { delete this.props[key]; },
      },
      classList: {
        add: (...names) => names.forEach((name) => classes.add(name)),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        contains: (name) => classes.has(name),
      },
      get childElementCount() { return this.children.length; },
      appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
      append(...children) { children.forEach((child) => this.appendChild(child)); },
      prepend(child) { child.parentNode = this; this.children.unshift(child); },
      remove() {
        if (this.parentNode !== null) {
          const siblings = this.parentNode.children;
          const index = siblings.indexOf(this);
          if (index >= 0) siblings.splice(index, 1);
        }
        this.parentNode = null;
      },
      setAttribute(key, value) { this.attributes[key] = value; },
      getAttribute(key) { return this.attributes[key] ?? null; },
      removeAttribute(key) { delete this.attributes[key]; },
      addEventListener() {}, removeEventListener() {}, click() {},
    };
  }
  const documentStub = {
    head: makeElement("head"), body: makeElement("body"), createElement: makeElement,
    querySelector: () => null, querySelectorAll: () => [],
  };
  return { ReactStub, makeElement, documentStub };
}

export const VIRTUAL_LIB_FILENAME = '/__virtual_lib.d.ts';

export const VIRTUAL_AMBIENT_DTS = `
declare function eval(x: string): unknown;
declare var NaN: number;
declare var Infinity: number;
declare function isNaN(number: number): boolean;
declare function isFinite(number: number): boolean;
declare function parseFloat(string: string): number;
declare function parseInt(string: string, radix?: number): number;
declare function encodeURIComponent(uriComponent: string | number | boolean): string;
declare function decodeURIComponent(encodedURIComponent: string): string;
declare function structuredClone<T>(value: T): T;
declare function queueMicrotask(callback: () => void): void;
declare function setTimeout(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearTimeout(id?: number): void;
declare function setInterval(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearInterval(id?: number): void;
declare function requestAnimationFrame(callback: (time: number) => void): number;
declare function cancelAnimationFrame(handle: number): void;

interface PropertyKey {}
interface PropertyDescriptor {
  configurable?: boolean;
  enumerable?: boolean;
  value?: any;
  writable?: boolean;
  get?(): any;
  set?(v: any): void;
}
interface TypedPropertyDescriptor<T> {
  enumerable?: boolean;
  configurable?: boolean;
  writable?: boolean;
  value?: T;
  get?: () => T;
  set?: (value: T) => void;
}
interface ThisType<T> {}
interface TemplateStringsArray extends ReadonlyArray<string> {
  readonly raw: readonly string[];
}
interface IArguments {
  [index: number]: any;
  length: number;
  callee: Function;
}
interface CallableFunction extends Function {
  apply<T, R>(this: (this: T) => R, thisArg: T): R;
  apply<T, A extends any[], R>(this: (this: T, ...args: A) => R, thisArg: T, args: A): R;
  call<T, A extends any[], R>(this: (this: T, ...args: A) => R, thisArg: T, ...args: A): R;
  bind<T>(this: T, thisArg: any): T;
  bind<T, A0, A extends any[], R>(this: (this: T, arg0: A0, ...args: A) => R, thisArg: T, arg0: A0): (...args: A) => R;
}
interface NewableFunction extends Function {
  apply<T>(this: new () => T, thisArg: T): void;
  call<T, A extends any[]>(this: new (...args: A) => T, thisArg: T, ...args: A): void;
}

type ClassDecorator = <TFunction extends Function>(target: TFunction) => TFunction | void;
type PropertyDecorator = (target: Object, propertyKey: string | symbol) => void;
type MethodDecorator = <T>(target: Object, propertyKey: string | symbol, descriptor: TypedPropertyDescriptor<T>) => TypedPropertyDescriptor<T> | void;
type ParameterDecorator = (target: Object, propertyKey: string | symbol | undefined, parameterIndex: number) => void;

type Record<K extends keyof any, T> = { [P in K]: T };
type Partial<T> = { [P in keyof T]?: T[P] };
type Required<T> = { [P in keyof T]-?: T[P] };
type Readonly<T> = { readonly [P in keyof T]: T[P] };
type Pick<T, K extends keyof T> = { [P in K]: T[P] };
type Omit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>;
type Exclude<T, U> = T extends U ? never : T;
type Extract<T, U> = T extends U ? T : never;
type NonNullable<T> = T & {};
type ReturnType<T extends (...args: any) => any> = T extends (...args: any) => infer R ? R : any;
type Parameters<T extends (...args: any) => any> = T extends (...args: infer P) => any ? P : never;
type ConstructorParameters<T extends abstract new (...args: any) => any> = T extends abstract new (...args: infer P) => any ? P : never;
type InstanceType<T extends abstract new (...args: any) => any> = T extends abstract new (...args: any) => infer R ? R : any;
type Awaited<T> = T extends null | undefined ? T : T extends object & { then(onfulfilled: infer F, ...args: infer _): any } ? F extends ((value: infer V, ...args: infer _) => any) ? Awaited<V> : never : T;

interface PromiseLike<T> {
  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null
  ): PromiseLike<TResult1 | TResult2>;
}

interface Promise<T> {
  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null
  ): Promise<TResult1 | TResult2>;
  catch<TResult = never>(
    onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null
  ): Promise<T | TResult>;
  finally(onfinally?: (() => void) | undefined | null): Promise<T>;
}

type PromiseSettledResult<T> =
  | { status: 'fulfilled'; value: T }
  | { status: 'rejected'; reason: any };

interface PromiseConstructorLike {
  new <T>(executor: (resolve: (value: T | PromiseLike<T>) => void, reject: (reason?: any) => void) => void): PromiseLike<T>;
}

interface PromiseConstructor {
  new <T>(executor: (resolve: (value: T | PromiseLike<T>) => void, reject: (reason?: any) => void) => void): Promise<T>;
  resolve<T>(value: T | PromiseLike<T>): Promise<T>;
  resolve(): Promise<void>;
  reject<T = never>(reason?: any): Promise<T>;
  all<T extends readonly unknown[] | []>(values: T): Promise<{ -readonly [P in keyof T]: Awaited<T[P]> }>;
  race<T extends readonly unknown[] | []>(values: T): Promise<Awaited<T[number]>>;
  allSettled<T extends readonly unknown[] | []>(values: T): Promise<{ -readonly [P in keyof T]: PromiseSettledResult<Awaited<T[P]>> }>;
  any<T extends readonly unknown[] | []>(values: T): Promise<Awaited<T[number]>>;
}
declare var Promise: PromiseConstructor;

interface IteratorYieldResult<TYield> {
  done?: false;
  value: TYield;
}
interface IteratorReturnResult<TReturn> {
  done: true;
  value: TReturn;
}
type IteratorResult<T, TReturn = any> = IteratorYieldResult<T> | IteratorReturnResult<TReturn>;

interface Iterator<T, TReturn = any, TNext = undefined> {
  next(...args: [] | [TNext]): IteratorResult<T, TReturn>;
  return?(value?: TReturn): IteratorResult<T, TReturn>;
  throw?(e?: any): IteratorResult<T, TReturn>;
}
interface Iterable<T> {
  [Symbol.iterator](): Iterator<T>;
}
interface IterableIterator<T> extends Iterator<T> {
  [Symbol.iterator](): IterableIterator<T>;
}
interface SymbolConstructor {
  readonly iterator: unique symbol;
  readonly toStringTag: unique symbol;
}
declare var Symbol: SymbolConstructor;

interface Array<T> {
  readonly length: number;
  toString(): string;
  push(...items: T[]): number;
  pop(): T | undefined;
  shift(): T | undefined;
  unshift(...items: T[]): number;
  concat(...items: (T | readonly T[])[]): T[];
  join(separator?: string): string;
  reverse(): T[];
  slice(start?: number, end?: number): T[];
  sort(compareFn?: (a: T, b: T) => number): this;
  splice(start: number, deleteCount?: number, ...items: T[]): T[];
  indexOf(searchElement: T, fromIndex?: number): number;
  lastIndexOf(searchElement: T, fromIndex?: number): number;
  includes(searchElement: T, fromIndex?: number): boolean;
  every<S extends T>(predicate: (value: T, index: number, array: T[]) => value is S): this is S[];
  every(predicate: (value: T, index: number, array: T[]) => unknown): boolean;
  some(predicate: (value: T, index: number, array: T[]) => unknown): boolean;
  forEach(callbackfn: (value: T, index: number, array: T[]) => void): void;
  map<U>(callbackfn: (value: T, index: number, array: T[]) => U): U[];
  filter<S extends T>(predicate: (value: T, index: number, array: T[]) => value is S): S[];
  filter(predicate: (value: T, index: number, array: T[]) => unknown): T[];
  reduce(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: T[]) => T): T;
  reduce<U>(callbackfn: (previousValue: U, currentValue: T, currentIndex: number, array: T[]) => U, initialValue: U): U;
  find<S extends T>(predicate: (value: T, index: number, obj: T[]) => value is S): S | undefined;
  find(predicate: (value: T, index: number, obj: T[]) => unknown): T | undefined;
  findIndex(predicate: (value: T, index: number, obj: T[]) => unknown): number;
  findLast<S extends T>(predicate: (value: T, index: number, array: T[]) => value is S): S | undefined;
  findLast(predicate: (value: T, index: number, array: T[]) => unknown): T | undefined;
  findLastIndex(predicate: (value: T, index: number, array: T[]) => unknown): number;
  flat<D extends number = 1>(depth?: D): any[];
  flatMap<U>(callback: (value: T, index: number, array: T[]) => U | readonly U[]): U[];
  fill(value: T, start?: number, end?: number): this;
  at(index: number): T | undefined;
  [n: number]: T;
  [Symbol.iterator](): IterableIterator<T>;
}

interface ReadonlyArray<T> {
  readonly length: number;
  concat(...items: (T | readonly T[])[]): T[];
  join(separator?: string): string;
  slice(start?: number, end?: number): T[];
  indexOf(searchElement: T, fromIndex?: number): number;
  includes(searchElement: T, fromIndex?: number): boolean;
  every(predicate: (value: T, index: number, array: readonly T[]) => unknown): boolean;
  some(predicate: (value: T, index: number, array: readonly T[]) => unknown): boolean;
  forEach(callbackfn: (value: T, index: number, array: readonly T[]) => void): void;
  map<U>(callbackfn: (value: T, index: number, array: readonly T[]) => U): U[];
  filter<S extends T>(predicate: (value: T, index: number, array: readonly T[]) => value is S): S[];
  filter(predicate: (value: T, index: number, array: readonly T[]) => unknown): T[];
  reduce<U>(callbackfn: (previousValue: U, currentValue: T, currentIndex: number, array: readonly T[]) => U, initialValue: U): U;
  find(predicate: (value: T, index: number, obj: readonly T[]) => unknown): T | undefined;
  findIndex(predicate: (value: T, index: number, obj: readonly T[]) => unknown): number;
  flatMap<U>(callback: (value: T, index: number, array: readonly T[]) => U | readonly U[]): U[];
  at(index: number): T | undefined;
  readonly [n: number]: T;
  [Symbol.iterator](): IterableIterator<T>;
}

interface ArrayConstructor {
  isArray(arg: any): arg is any[];
  of<T>(...items: T[]): T[];
  from<T>(iterable: Iterable<T> | ArrayLike<T>): T[];
  from<T, U>(iterable: Iterable<T> | ArrayLike<T>, mapfn: (v: T, k: number) => U): U[];
}
declare var Array: ArrayConstructor;
interface ArrayLike<T> {
  readonly length: number;
  readonly [n: number]: T;
}

interface String {
  readonly length: number;
  charAt(pos: number): string;
  charCodeAt(index: number): number;
  concat(...strings: string[]): string;
  indexOf(searchString: string, position?: number): number;
  lastIndexOf(searchString: string, position?: number): number;
  includes(searchString: string, position?: number): boolean;
  startsWith(searchString: string, position?: number): boolean;
  endsWith(searchString: string, endPosition?: number): boolean;
  slice(start?: number, end?: number): string;
  substring(start: number, end?: number): string;
  toLowerCase(): string;
  toUpperCase(): string;
  trim(): string;
  trimStart(): string;
  trimEnd(): string;
  split(splitter: string | RegExp, limit?: number): string[];
  replace(searchValue: string | RegExp, replaceValue: string | ((substring: string, ...args: any[]) => string)): string;
  replaceAll(searchValue: string | RegExp, replaceValue: string): string;
  match(regexp: string | RegExp): RegExpMatchArray | null;
  padStart(maxLength: number, fillString?: string): string;
  padEnd(maxLength: number, fillString?: string): string;
  repeat(count: number): string;
  localeCompare(that: string): number;
  readonly [index: number]: string;
  [Symbol.iterator](): IterableIterator<string>;
}
declare var String: { (value?: any): string; new (value?: any): String; };

interface RegExpMatchArray extends Array<string> {
  index?: number;
  input?: string;
}

interface RegExp {
  exec(string: string): RegExpMatchArray | null;
  test(string: string): boolean;
  readonly source: string;
  readonly flags: string;
  lastIndex: number;
}
declare var RegExp: {
  new (pattern: string | RegExp, flags?: string): RegExp;
  (pattern: string | RegExp, flags?: string): RegExp;
};

interface Number {
  toFixed(fractionDigits?: number): string;
  toString(radix?: number): string;
}
interface NumberConstructor {
  (value?: any): number;
  new (value?: any): Number;
  isFinite(number: unknown): boolean;
  isInteger(number: unknown): boolean;
  isNaN(number: unknown): boolean;
  parseFloat(string: string): number;
  parseInt(string: string, radix?: number): number;
  readonly MAX_SAFE_INTEGER: number;
  readonly MIN_SAFE_INTEGER: number;
}
declare var Number: NumberConstructor;

interface Boolean {}
declare var Boolean: { (value?: any): boolean; new (value?: any): Boolean; };

interface Function {
  readonly name: string;
  readonly length: number;
  apply(thisArg: any, argArray?: any): any;
  call(thisArg: any, ...argArray: any[]): any;
  bind(thisArg: any, ...argArray: any[]): any;
}
interface Object {
  toString(): string;
  hasOwnProperty(v: PropertyKey): boolean;
}
interface ObjectConstructor {
  keys(o: object): string[];
  values<T>(o: { [s: string]: T } | ArrayLike<T>): T[];
  entries<T>(o: { [s: string]: T } | ArrayLike<T>): [string, T][];
  assign<T extends {}, U>(target: T, source: U): T & U;
  assign<T extends {}, U, V>(target: T, source1: U, source2: V): T & U & V;
  assign(target: object, ...sources: any[]): any;
  freeze<T extends Function>(f: T): T;
  freeze<T extends { [idx: string]: U | null | undefined | object }, U extends string | bigint | number | boolean | symbol>(o: T): Readonly<T>;
  freeze<T>(o: T): Readonly<T>;
  is(value1: any, value2: any): boolean;
  hasOwn(o: object, v: PropertyKey): boolean;
  fromEntries<T = any>(entries: Iterable<readonly [PropertyKey, T]>): { [k: string]: T };
}
declare var Object: ObjectConstructor;

interface Map<K, V> {
  readonly size: number;
  clear(): void;
  delete(key: K): boolean;
  get(key: K): V | undefined;
  has(key: K): boolean;
  set(key: K, value: V): this;
  forEach(callbackfn: (value: V, key: K, map: Map<K, V>) => void): void;
  keys(): IterableIterator<K>;
  values(): IterableIterator<V>;
  entries(): IterableIterator<[K, V]>;
  [Symbol.iterator](): IterableIterator<[K, V]>;
}
interface MapConstructor {
  new <K = any, V = any>(entries?: Iterable<readonly [K, V]> | null): Map<K, V>;
}
declare var Map: MapConstructor;

interface Set<T> {
  readonly size: number;
  add(value: T): this;
  clear(): void;
  delete(value: T): boolean;
  has(value: T): boolean;
  forEach(callbackfn: (value: T, value2: T, set: Set<T>) => void): void;
  values(): IterableIterator<T>;
  keys(): IterableIterator<T>;
  [Symbol.iterator](): IterableIterator<T>;
}
interface SetConstructor {
  new <T = any>(values?: Iterable<T> | null): Set<T>;
}
declare var Set: SetConstructor;

interface WeakMap<K extends object, V> {
  delete(key: K): boolean;
  get(key: K): V | undefined;
  has(key: K): boolean;
  set(key: K, value: V): this;
}
declare var WeakMap: { new <K extends object = object, V = any>(): WeakMap<K, V>; };

interface WeakSet<T extends object> {
  add(value: T): this;
  delete(value: T): boolean;
  has(value: T): boolean;
}
declare var WeakSet: { new <T extends object = object>(): WeakSet<T>; };

interface Math {
  readonly PI: number;
  abs(x: number): number;
  ceil(x: number): number;
  floor(x: number): number;
  round(x: number): number;
  max(...values: number[]): number;
  min(...values: number[]): number;
  pow(x: number, y: number): number;
  sqrt(x: number): number;
  random(): number;
  sign(x: number): number;
  trunc(x: number): number;
}
declare var Math: Math;

interface JSON {
  parse(text: string): any;
  stringify(value: any, replacer?: any, space?: string | number): string;
}
declare var JSON: JSON;

interface Date {
  getTime(): number;
  toISOString(): string;
  toLocaleTimeString(locales?: string): string;
}
interface DateConstructor {
  new (): Date;
  new (value: number | string | Date): Date;
  now(): number;
  parse(s: string): number;
}
declare var Date: DateConstructor;

interface Error {
  name: string;
  message: string;
  stack?: string;
}
interface ErrorConstructor {
  new (message?: string): Error;
  (message?: string): Error;
}
declare var Error: ErrorConstructor;
declare var TypeError: ErrorConstructor;
declare var RangeError: ErrorConstructor;
declare var SyntaxError: ErrorConstructor;

interface Console {
  log(...data: any[]): void;
  warn(...data: any[]): void;
  error(...data: any[]): void;
  info(...data: any[]): void;
}
declare var console: Console;

interface Performance {
  now(): number;
}
declare var performance: Performance;

interface Event {
  readonly type: string;
  readonly target: EventTarget | null;
  readonly currentTarget: EventTarget | null;
  preventDefault(): void;
  stopPropagation(): void;
}
declare var Event: { new (type: string, eventInitDict?: { bubbles?: boolean; cancelable?: boolean }): Event };
interface StorageEvent extends Event {
  readonly key: string | null;
  readonly oldValue: string | null;
  readonly newValue: string | null;
  readonly storageArea: Storage | null;
}
declare var StorageEvent: {
  new (type: string, eventInitDict?: { key?: string | null; newValue?: string | null; oldValue?: string | null }): StorageEvent;
};
interface CustomEvent<T = any> extends Event {
  readonly detail: T;
}
interface MouseEvent extends Event {
  readonly clientX: number;
  readonly clientY: number;
}
interface KeyboardEvent extends Event {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}
interface FocusEvent extends Event {}

interface EventTarget {
  addEventListener(type: string, listener: ((evt: any) => void) | null, options?: any): void;
  removeEventListener(type: string, listener: ((evt: any) => void) | null, options?: any): void;
  dispatchEvent(event: Event): boolean;
}

interface AbortSignal extends EventTarget {
  readonly aborted: boolean;
  readonly reason: any;
  onabort: (() => void) | null;
}
interface AbortController {
  readonly signal: AbortSignal;
  abort(reason?: any): void;
}
declare var AbortController: { new (): AbortController };

interface Headers {
  get(name: string): string | null;
  has(name: string): boolean;
}
interface Response {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: Headers;
  json(): Promise<any>;
  text(): Promise<string>;
}
interface RequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}
declare function fetch(input: string, init?: RequestInit): Promise<Response>;

interface URLSearchParams {
  get(name: string): string | null;
  set(name: string, value: string): void;
  toString(): string;
}
declare var URLSearchParams: { new (init?: string | Record<string, string>): URLSearchParams };

interface URL {
  href: string;
  pathname: string;
  searchParams: URLSearchParams;
}
declare var URL: {
  new (url: string, base?: string): URL;
  createObjectURL(obj: any): string;
  revokeObjectURL(url: string): void;
};

interface Storage {
  readonly length: number;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
}
declare var localStorage: Storage;
declare var sessionStorage: Storage;
interface Crypto {
  randomUUID(): string;
}
declare var crypto: Crypto;

interface Node extends EventTarget {
  textContent: string | null;
}
interface Element extends Node {
  tagName: string;
  className: string;
  innerHTML: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  querySelector(selectors: string): HTMLElement | null;
  querySelectorAll(selectors: string): HTMLElement[];
}
interface HTMLElement extends Element {
  dataset: Record<string, string | undefined>;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  scrollTop: number;
  scrollLeft: number;
  scrollHeight: number;
  clientHeight: number;
  focus(): void;
  click(): void;
}
interface HTMLInputElement extends HTMLElement { value: string; checked: boolean; disabled: boolean; }
interface HTMLTextAreaElement extends HTMLElement { value: string; disabled: boolean; }
interface HTMLButtonElement extends HTMLElement { disabled: boolean; }
interface HTMLSelectElement extends HTMLElement { value: string; disabled: boolean; }
interface HTMLFormElement extends HTMLElement { reset(): void; }
interface HTMLDivElement extends HTMLElement {}

interface Document extends Node {
  body: HTMLElement;
  head: HTMLElement;
  activeElement: Element | null;
  getElementById(id: string): HTMLElement | null;
  querySelector(selectors: string): HTMLElement | null;
  querySelectorAll(selectors: string): HTMLElement[];
  createElement(tagName: string): HTMLElement;
}
declare var document: Document;

interface MessageEvent<T = any> extends Event {
  readonly data: T;
  readonly origin: string;
}

interface IntersectionObserverEntry {
  readonly isIntersecting: boolean;
  readonly target: Element;
  readonly intersectionRatio: number;
}

interface IntersectionObserverInit {
  root?: Element | Document | null;
  rootMargin?: string;
  threshold?: number | number[];
}

type IntersectionObserverCallback = (
  entries: IntersectionObserverEntry[],
  observer: IntersectionObserver
) => void;

interface IntersectionObserver {
  observe(target: Element): void;
  unobserve(target: Element): void;
  disconnect(): void;
}
declare var IntersectionObserver: {
  new (callback: IntersectionObserverCallback, options?: IntersectionObserverInit): IntersectionObserver;
};

interface Window extends EventTarget {
  localStorage: Storage;
  document: Document;
  innerWidth: number;
  innerHeight: number;
  location: { href: string; pathname: string; search: string; hash: string; origin: string };
  trackEvent?: (eventName: string, payload?: Record<string, unknown>) => void;
  matchMedia?(query: string): {
    matches: boolean;
    addEventListener?(t: string, cb: () => void): void;
    removeEventListener?(t: string, cb: () => void): void;
  };
  postMessage(message: any, targetOrigin: string): void;
}
declare var window: Window;
declare var globalThis: Record<string, any>;

declare namespace React {
  export type Key = string | number;
  export type ReactNode =
    | ReactElement
    | string
    | number
    | boolean
    | null
    | undefined
    | Iterable<ReactNode>;
  export interface ReactElement<P = any> {
    type: any;
    props: P;
    key: Key | null;
  }
  export type PropsWithChildren<P = {}> = P & { children?: ReactNode };
  export type FC<P = {}> = ((props: PropsWithChildren<P>) => ReactNode) & {
    displayName?: string;
  };
  export type ComponentType<P = {}> = FC<P>;
  export type SetStateAction<S> = S | ((prevState: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export type MutableRefObject<T> = { current: T };
  export type RefObject<T> = { readonly current: T | null };
  export type CSSProperties = Record<string, string | number | undefined>;
  export type ChangeEvent<T = HTMLElement> = { target: T; currentTarget: T; preventDefault(): void };
  export type KeyboardEvent<T = HTMLElement> = { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; preventDefault(): void; target: T };
  export type FormEvent<T = HTMLElement> = { preventDefault(): void; currentTarget: T };
  export type MouseEvent<T = HTMLElement> = { preventDefault(): void; stopPropagation(): void; currentTarget: T };
  export type FocusEvent<T = HTMLElement> = { currentTarget: T };
  export type UIEvent<T = HTMLElement> = { target: T; currentTarget: T };
  export type Context<T> = { Provider: FC<{ value: T }>; Consumer: any };
}

interface __LabDomElementProps<T = HTMLElement> {
  children?: React.ReactNode;
  key?: React.Key;
  className?: string;
  id?: string;
  role?: string;
  style?: React.CSSProperties;
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  checked?: boolean;
  disabled?: boolean;
  placeholder?: string;
  type?: string;
  htmlFor?: string;
  tabIndex?: number;
  onClick?: (e: React.MouseEvent<T>) => void;
  onChange?: (e: React.ChangeEvent<T>) => void;
  onInput?: (e: React.ChangeEvent<T>) => void;
  onKeyDown?: (e: React.KeyboardEvent<T>) => void;
  onSubmit?: (e: React.FormEvent<T>) => void;
  onFocus?: (e: React.FocusEvent<T>) => void;
  onBlur?: (e: React.FocusEvent<T>) => void;
  onScroll?: (e: React.UIEvent<T>) => void;
  [propName: string]: any;
}

declare namespace JSX {
  type Element = React.ReactNode;
  type ElementType = string | ((props: any) => React.ReactNode);
  interface IntrinsicAttributes {
    key?: React.Key | null;
  }
  interface IntrinsicElements {
    input: __LabDomElementProps<HTMLInputElement>;
    textarea: __LabDomElementProps<HTMLTextAreaElement>;
    select: __LabDomElementProps<HTMLSelectElement>;
    button: __LabDomElementProps<HTMLButtonElement>;
    form: __LabDomElementProps<HTMLFormElement>;
    [elemName: string]: __LabDomElementProps<HTMLElement>;
  }
  interface ElementAttributesProperty {
    props: {};
  }
  interface ElementChildrenAttribute {
    children: {};
  }
}

declare module 'react' {
  export type Key = React.Key;
  export type ReactNode = React.ReactNode;
  export type ReactElement<P = any> = React.ReactElement<P>;
  export type PropsWithChildren<P = {}> = React.PropsWithChildren<P>;
  export type FC<P = {}> = React.FC<P>;
  export type ComponentType<P = {}> = React.ComponentType<P>;
  export type SetStateAction<S> = React.SetStateAction<S>;
  export type Dispatch<A> = React.Dispatch<A>;
  export type MutableRefObject<T> = React.MutableRefObject<T>;
  export type RefObject<T> = React.RefObject<T>;
  export type CSSProperties = React.CSSProperties;
  export type ChangeEvent<T = HTMLElement> = React.ChangeEvent<T>;
  export type KeyboardEvent<T = HTMLElement> = React.KeyboardEvent<T>;
  export type FormEvent<T = HTMLElement> = React.FormEvent<T>;
  export type MouseEvent<T = HTMLElement> = React.MouseEvent<T>;
  export type FocusEvent<T = HTMLElement> = React.FocusEvent<T>;
  export type UIEvent<T = HTMLElement> = React.UIEvent<T>;
  export type Context<T> = React.Context<T>;

  export function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, Dispatch<A>];
  export function useReducer<S, A, I>(reducer: (state: S, action: A) => S, initialArg: I, init: (i: I) => S): [S, Dispatch<A>];
  export function useEffect(effect: () => void | (() => void), deps?: readonly any[]): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: readonly any[]): void;
  export function useRef<T>(initialValue: T): MutableRefObject<T>;
  export function useRef<T = undefined>(): MutableRefObject<T | undefined>;
  export function useMemo<T>(factory: () => T, deps: readonly any[]): T;
  export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: readonly any[]): T;
  export function useId(): string;
  export function useSyncExternalStore<Snapshot>(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => Snapshot,
    getServerSnapshot?: () => Snapshot
  ): Snapshot;
  export function useTransition(): [boolean, (callback: () => void) => void];
  export function useDeferredValue<T>(value: T): T;
  export function startTransition(callback: () => void): void;
  export function memo<P>(component: FC<P>): FC<P>;
  export function Fragment(props: { children?: ReactNode; key?: Key }): ReactNode;
  export function StrictMode(props: { children?: ReactNode }): ReactNode;
  export function Suspense(props: { fallback?: ReactNode; children?: ReactNode }): ReactNode;
  export function createContext<T>(defaultValue: T): Context<T>;
  export function useContext<T>(context: Context<T>): T;
  export function createElement(type: any, props?: any, ...children: any[]): ReactElement;
  export function cloneElement(element: ReactElement, props?: any, ...children: any[]): ReactElement;
  export function isValidElement(object: unknown): object is ReactElement;
  export const Children: {
    toArray(children: ReactNode): ReactNode[];
    count(children: ReactNode): number;
  };

  const ReactDefault: {
    useState: typeof useState;
    useReducer: typeof useReducer;
    useEffect: typeof useEffect;
    useLayoutEffect: typeof useLayoutEffect;
    useRef: typeof useRef;
    useMemo: typeof useMemo;
    useCallback: typeof useCallback;
    useId: typeof useId;
    useSyncExternalStore: typeof useSyncExternalStore;
    useTransition: typeof useTransition;
    useDeferredValue: typeof useDeferredValue;
    startTransition: typeof startTransition;
    memo: typeof memo;
    Fragment: typeof Fragment;
    StrictMode: typeof StrictMode;
    Suspense: typeof Suspense;
    createContext: typeof createContext;
    useContext: typeof useContext;
    createElement: typeof createElement;
    cloneElement: typeof cloneElement;
    isValidElement: typeof isValidElement;
    Children: typeof Children;
  };
  export default ReactDefault;
}

declare module 'react/jsx-runtime' {
  export const Fragment: typeof import('react').Fragment;
  export function jsx(type: any, props: any, key?: any): React.ReactElement;
  export function jsxs(type: any, props: any, key?: any): React.ReactElement;
  export function jsxDEV(type: any, props: any, key?: any): React.ReactElement;
  export namespace JSX {
    type Element = React.ReactNode;
    type ElementType = string | ((props: any) => React.ReactNode);
    interface IntrinsicAttributes {
      key?: React.Key | null;
    }
    interface IntrinsicElements {
      input: __LabDomElementProps<HTMLInputElement>;
      textarea: __LabDomElementProps<HTMLTextAreaElement>;
      select: __LabDomElementProps<HTMLSelectElement>;
      button: __LabDomElementProps<HTMLButtonElement>;
      form: __LabDomElementProps<HTMLFormElement>;
      [elemName: string]: __LabDomElementProps<HTMLElement>;
    }
  }
}

declare module 'react-dom/client' {
  export interface Root {
    render(children: React.ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: HTMLElement): Root;
  export function hydrateRoot(container: HTMLElement, initialChildren: React.ReactNode): Root;
}

declare module '@lab/test' {
  export function describe(name: string, fn: () => void | Promise<void>): void;
  export function it(name: string, fn: () => void | Promise<void>): void;
  export function test(name: string, fn: () => void | Promise<void>): void;
  export function beforeEach(fn: () => void | Promise<void>): void;
  export function afterEach(fn: () => void | Promise<void>): void;

  export interface SpyFunction<A extends any[] = any[], R = any> {
    (...args: A): R;
    mock: {
      calls: A[];
      results: Array<{ type: 'return' | 'throw'; value: unknown }>;
    };
    mockClear(): void;
  }
  export function fn<A extends any[] = any[], R = any>(impl?: (...args: A) => R): SpyFunction<A, R>;

  export interface Expectation {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toContain(expected: unknown): void;
    toMatch(expected: string | RegExp): void;
    toThrow(expected?: string | RegExp): void;
    toHaveLength(length: number): void;
    toBeTruthy(): void;
    toBeFalsy(): void;
    toBeNull(): void;
    toBeUndefined(): void;
    toBeDefined(): void;
    toBeGreaterThan(n: number): void;
    toBeLessThan(n: number): void;
    toBeCloseTo(n: number, precision?: number): void;
    toHaveBeenCalled(): void;
    toHaveBeenCalledTimes(n: number): void;
    toHaveBeenCalledWith(...args: unknown[]): void;
    readonly not: Expectation;
  }
  export function expect(actual: unknown): Expectation;
  export function deepFreeze<T>(obj: T): T;
  export interface RenderResult {
    container: HTMLElement;
    unmount(): void;
    rerender(el: React.ReactNode): void;
    getByText(text: string | RegExp): HTMLElement;
    queryByText(text: string | RegExp): HTMLElement | null;
    getAllByText(text: string | RegExp): HTMLElement[];
    getByRole(role: string, opts?: { name?: string | RegExp }): HTMLElement;
    getByLabelText(text: string | RegExp): HTMLElement;
    getByPlaceholderText(text: string | RegExp): HTMLElement;
    getByTestId(id: string): HTMLElement;
  }
  export function render(element: React.ReactNode): RenderResult;
  export const fireEvent: {
    click(element: HTMLElement): void;
    change(element: HTMLElement, init: { target: { value?: string; checked?: boolean } }): void;
    keyDown(element: HTMLElement, init: { key: string; code?: string; ctrlKey?: boolean; shiftKey?: boolean }): void;
    submit(element: HTMLElement): void;
    scroll(element: HTMLElement, init?: { target?: { scrollTop?: number; scrollLeft?: number } }): void;
  };
  export function waitFor(callback: () => void | Promise<void>, opts?: { timeout?: number }): Promise<void>;
  export function cleanup(): void;
}
`;

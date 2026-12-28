/** 共用真实客户端控制器环境；调用方提供源码与隔离的 HTTP 响应。 */
import assert from "node:assert/strict";
import vm from "node:vm";
import { createBrowserStubs } from "./browser.mjs";

export async function createClientHarness({ source, payload, services = {}, inject, now = Date.now, random = Math.random, matchMedia, animationFrames = false, computedStyle, windowOverrides = {} }) {
  const { ReactStub, documentStub } = createBrowserStubs();
  const effects = [], timers = new Map(), frames = new Map();
  let registration, controller, SettingsPage;
  const windowStub = { innerWidth: 1100, innerHeight: 800, addEventListener() {}, removeEventListener() {}, matchMedia, ...windowOverrides,
    __ModuleLoader__: { load: (value) => { registration = value; } } };
  const json = (value) => ({ ok: true, status: 200, text: async () => JSON.stringify(value) });
  let respond = async (url) => json(url.split("?")[0].endsWith("/state") ? payload : { rev: 0, scene: null });
  vm.runInNewContext(source, {
    window: windowStub,
    document: documentStub, fetch: (...args) => respond(...args), console, URLSearchParams, AbortController,
    getComputedStyle: computedStyle ? (element) => computedStyle(element, documentStub) : undefined,
    Date: class extends Date { static now() { return now(); } },
    Math: Object.assign(Object.create(Math), { random }),
    setTimeout: (fn, ms) => { const id = {}; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: animationFrames ? (fn) => { const id = {}; frames.set(id, fn); return id; } : (fn) => fn(),
    cancelAnimationFrame: animationFrames ? (id) => frames.delete(id) : undefined,
    performance: { now },
  }, { filename: "client.js" });
  const exported = registration.factory((name) => { assert.equal(name, "react"); return ReactStub; });
  exported.apply({
    inject,
    get: (name) => services[name], on: () => () => {},
    effect: (fn) => { const cleanup = fn(); if (typeof cleanup === "function") effects.push(cleanup); },
    slots: {
      inject: (_name, fn) => fn(),
      register: (meta, component) => {
        controller = meta.inject().controller;
        if (meta.name === "settings.section") SettingsPage = component;
        return () => {};
      },
    },
  });
  await controller.load(); await new Promise(setImmediate); controller.stopSceneWatch();
  return {
    controller, timers, frames, documentStub, windowStub, SettingsPage, ReactStub,
    setFetch: (fn) => { respond = fn; },
    dispose: () => effects.reverse().forEach((cleanup) => cleanup()),
  };
}

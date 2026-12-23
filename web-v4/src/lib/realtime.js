import { useEffect, useRef } from 'react';

const listeners = new Map(); // topic -> Set<fn>
let eventSource = null;

function ensureConnection() {
  if (eventSource || typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return;
  }
  eventSource = new EventSource('/api/realtime/stream', { withCredentials: true });
  eventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      const topic = data?.topic;
      if (!topic || topic === 'connected') return;
      const set = listeners.get(topic);
      if (set) {
        for (const fn of set) {
          fn(data);
        }
      }
    } catch {
      // Ignore malformed keepalive/event payloads
    }
  };
}

function cleanupIfIdle() {
  if (listeners.size === 0 && eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

/**
 * Subscribe a component to one or more backend real-time SSE topics.
 */
export function useRealtimeTopic(topics, onUpdate, { debounceMs = 150, enabled = true } = {}) {
  const callbackRef = useRef(onUpdate);
  callbackRef.current = onUpdate;

  const topicKey = Array.isArray(topics) ? topics.join('|') : String(topics || '');

  useEffect(() => {
    if (!enabled || !topicKey) return undefined;
    const topicList = topicKey.split('|').filter(Boolean);
    if (topicList.length === 0) return undefined;

    ensureConnection();

    let timer = null;
    const handler = (data) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        callbackRef.current?.(data);
      }, debounceMs);
    };

    for (const topic of topicList) {
      if (!listeners.has(topic)) {
        listeners.set(topic, new Set());
      }
      listeners.get(topic).add(handler);
    }

    return () => {
      if (timer) clearTimeout(timer);
      for (const topic of topicList) {
        const set = listeners.get(topic);
        if (set) {
          set.delete(handler);
          if (set.size === 0) {
            listeners.delete(topic);
          }
        }
      }
      cleanupIfIdle();
    };
  }, [topicKey, debounceMs, enabled]);
}

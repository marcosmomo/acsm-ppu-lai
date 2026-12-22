const topicMatches = (filter, topic) => {
  const wanted = String(filter || '').split('/');
  const actual = String(topic || '').split('/');
  for (let index = 0; index < wanted.length; index += 1) {
    if (wanted[index] === '#') return index === wanted.length - 1;
    if (index >= actual.length) return false;
    if (wanted[index] !== '+' && wanted[index] !== actual[index]) return false;
  }
  return wanted.length === actual.length;
};

const MAX_PENDING_BOOTSTRAP_MESSAGES = 500;

export default class BackendMqttClient {
  constructor({ streamUrl = '/api/acsm/mqtt/stream', publishUrl = '/api/acsm/mqtt/publish' } = {}) {
    this.streamUrl = streamUrl;
    this.publishUrl = publishUrl;
    this.connected = false;
    this.ended = false;
    this.listeners = new Map();
    this.subscriptions = new Set();
    this.pendingBootstrapMessages = [];
    this.source = null;
  }

  on(event, listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(listener);
    return this;
  }

  emit(event, ...args) {
    for (const listener of this.listeners.get(event) || []) listener(...args);
  }

  connect() {
    if (this.ended || this.source || typeof EventSource === 'undefined') {
      if (typeof EventSource === 'undefined') this.emit('error', new Error('EventSource is unavailable.'));
      return this;
    }
    this.source = new EventSource(this.streamUrl, { withCredentials: true });
    this.source.addEventListener('mqtt', (event) => {
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      if (packet.type === 'connect') {
        this.connected = true;
        this.emit('connect');
        return;
      }
      if (packet.type === 'message' && [...this.subscriptions].some((filter) => topicMatches(filter, packet.topic))) {
        this.emit('message', packet.topic, packet.payload || '', { qos: packet.qos || 0, retain: Boolean(packet.retain) });
      } else if (packet.type === 'message' && this.subscriptions.size === 0) {
        this.pendingBootstrapMessages.push({
          topic: packet.topic,
          payload: packet.payload || '',
          qos: packet.qos || 0,
          retain: Boolean(packet.retain),
        });
        if (this.pendingBootstrapMessages.length > MAX_PENDING_BOOTSTRAP_MESSAGES) {
          this.pendingBootstrapMessages.splice(0, this.pendingBootstrapMessages.length - MAX_PENDING_BOOTSTRAP_MESSAGES);
        }
      }
      if (packet.type === 'error') this.emit('error', new Error(packet.code || 'mqtt_gateway_error'));
    });
    this.source.onerror = () => {
      const wasConnected = this.connected;
      this.connected = false;
      if (wasConnected) this.emit('offline');
      if (!this.ended) this.emit('reconnect');
    };
    return this;
  }

  subscribe(filters, options, callback) {
    if (typeof options === 'function') callback = options;
    const topics = (Array.isArray(filters) ? filters : [filters]).map((item) => typeof item === 'string' ? item : item?.topic).filter(Boolean);
    for (const topic of topics) this.subscriptions.add(topic);
    queueMicrotask(() => {
      const pending = this.pendingBootstrapMessages;
      this.pendingBootstrapMessages = [];
      for (const packet of pending) {
        if ([...this.subscriptions].some((filter) => topicMatches(filter, packet.topic))) {
          this.emit('message', packet.topic, packet.payload, { qos: packet.qos, retain: packet.retain });
        } else {
          this.pendingBootstrapMessages.push(packet);
        }
      }
      if (this.pendingBootstrapMessages.length > MAX_PENDING_BOOTSTRAP_MESSAGES) {
        this.pendingBootstrapMessages.splice(0, this.pendingBootstrapMessages.length - MAX_PENDING_BOOTSTRAP_MESSAGES);
      }
      callback?.(null, topics.map((topic) => ({ topic, qos: 1 })));
    });
    return this;
  }

  unsubscribe(filters, callback) {
    const topics = Array.isArray(filters) ? filters : [filters];
    for (const topic of topics) this.subscriptions.delete(typeof topic === 'string' ? topic : topic?.topic);
    queueMicrotask(() => callback?.(null));
    return this;
  }

  publish(topic, payload, options, callback) {
    if (typeof options === 'function') callback = options;
    const error = new Error('MQTT publishing is disabled in the read-only local gateway.');
    fetch(this.publishUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, payload: String(payload ?? ''), options: typeof options === 'object' ? options : {} }),
    }).then(async (response) => {
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || error.message);
      callback?.(null);
    }).catch((reason) => callback?.(reason instanceof Error ? reason : error));
    return this;
  }

  end(force, options, callback) {
    if (typeof options === 'function') callback = options;
    this.ended = true;
    this.connected = false;
    this.source?.close();
    this.source = null;
    this.pendingBootstrapMessages = [];
    this.emit('close');
    callback?.();
    return this;
  }
}

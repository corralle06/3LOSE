// The only file that knows PeerJS. It offers a small transport interface, so another
// technology can take its place without changes elsewhere:
//
//   transport.host(code, { onReady, onLink, onError })
//   transport.join(code, { onLink, onError })
//   transport.close()
//   link.send(message), link.close(), link.listen({ onMessage, onClose })

export const TRANSPORT_ERROR = Object.freeze({
  LIBRARY_UNAVAILABLE: 'LIBRARY_UNAVAILABLE',
  CODE_TAKEN: 'CODE_TAKEN',
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  CONNECTION_FAILED: 'CONNECTION_FAILED',
});

const ERRORS = {
  'unavailable-id': TRANSPORT_ERROR.CODE_TAKEN,
  'peer-unavailable': TRANSPORT_ERROR.ROOM_NOT_FOUND,
};
const RECONNECT_DELAY = 3000;

let library = null;
function loadLibrary({ url, integrity }) {
  library ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    Object.assign(script, { src: url, integrity, crossOrigin: 'anonymous' });
    script.onload = () => resolve(window.Peer);
    script.onerror = () => {
      library = null; // allows another attempt
      script.remove();
      reject(new Error(TRANSPORT_ERROR.LIBRARY_UNAVAILABLE));
    };
    document.head.append(script);
  });
  return library;
}

const wrapConnection = (connection) => ({
  send: (message) => {
    if (connection.open) connection.send(message);
  },
  close: () => connection.close(),
  listen: ({ onMessage, onClose }) => {
    connection.on('data', onMessage);
    connection.on('close', onClose);
    connection.on('error', onClose);
  },
});

export function createPeerTransport({ library: source, roomPrefix, server }) {
  let peer = null;
  let closed = false;

  // Creates a Peer and reports errors until `isEstablished()` is true. Afterwards the
  // players talk directly, so trouble with the signalling server is no longer fatal.
  const createPeer = async (id, onError, isEstablished) => {
    let Peer;
    try {
      Peer = await loadLibrary(source);
    } catch {
      if (!closed) onError(TRANSPORT_ERROR.LIBRARY_UNAVAILABLE);
      return null;
    }
    if (closed) return null;
    const options = { ...(server ?? {}), debug: 0 };
    peer = id ? new Peer(id, options) : new Peer(options);
    peer.on('error', ({ type }) => {
      if (!closed && !isEstablished()) onError(ERRORS[type] ?? TRANSPORT_ERROR.CONNECTION_FAILED);
    });
    return peer;
  };

  return {
    async host(code, { onReady, onLink, onError }) {
      let ready = false;
      const host = await createPeer(`${roomPrefix}${code}`, onError, () => ready);
      if (!host) return;
      // "open" is reported again after a reconnection.
      host.on('open', () => {
        if (!ready) onReady();
        ready = true;
      });
      // Without the signalling server nobody could join or come back.
      host.on('disconnected', () => {
        if (!ready) return;
        setTimeout(() => {
          if (!closed && !host.destroyed && host.disconnected) host.reconnect();
        }, RECONNECT_DELAY);
      });
      host.on('connection', (connection) => {
        connection.on('open', () => onLink(wrapConnection(connection)));
      });
    },

    async join(code, { onLink, onError }) {
      let linked = false;
      const guest = await createPeer(null, onError, () => linked);
      if (!guest) return;
      guest.on('open', () => {
        if (linked) return;
        const connection = guest.connect(`${roomPrefix}${code}`, { reliable: true, serialization: 'json' });
        connection.on('open', () => {
          linked = true;
          onLink(wrapConnection(connection));
        });
      });
    },

    close() {
      closed = true;
      peer?.destroy();
    },
  };
}

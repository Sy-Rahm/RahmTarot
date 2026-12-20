import { once } from "node:events";

export async function listen(server, port, host) {
  server.listen({ port, host, exclusive: true });
  await once(server, "listening");
  return server;
}

export function closeListeners(servers) {
  return Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
}

const unavailable = new Set(["EADDRINUSE", "EACCES", "EPERM"]);
const missingIPv6 = new Set(["EADDRNOTAVAIL", "EAFNOSUPPORT", "EPROTONOSUPPORT"]);

export async function listenOnLocalhost(createServer, requestedPort) {
  const candidates = requestedPort ? [Number(requestedPort), 0] : [80, 4179, 0];
  for (const port of new Set(candidates)) {
    const servers = [];
    try {
      const ipv4 = await listen(createServer(), port, "127.0.0.1");
      servers.push(ipv4);
      const actualPort = ipv4.address().port;
      // Browsers may resolve localhost to either loopback address.
      try {
        servers.push(await listen(createServer(), actualPort, "::1"));
      } catch (error) {
        if (!missingIPv6.has(error.code)) throw error;
      }

      // Preserve existing room bookmarks, cookies and settings on the old origin.
      if (!requestedPort && actualPort === 80) {
        try {
          servers.push(await listen(createServer(), 4179, "127.0.0.1"));
        } catch (error) {
          if (!unavailable.has(error.code)) throw error;
        }
      }
      return servers;
    } catch (error) {
      await closeListeners(servers);
      if (!unavailable.has(error.code) || port === 0) throw error;
    }
  }
}

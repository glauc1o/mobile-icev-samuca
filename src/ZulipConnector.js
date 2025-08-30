// ZulipConnector.js
// Node 18+ (global fetch, FormData) – no extra deps
// If you prefer the official client, see alt version below.

class ZulipConnector {
  constructor(apiKey, apiUrl, email) {
    this.apiKey = apiKey;         // e.g. "abcd123..."
    this.apiUrl = apiUrl.replace(/\/$/, ""); // e.g. "https://chat.brickabode.com"
    this.email = email;           // e.g. "bot@example.com"
    this.authHeader = "Basic " + Buffer.from(`${this.email}:${this.apiKey}`).toString("base64");
  }

  async getStreamId(stream) {
    if (typeof stream === "number") return stream;
    // Resolve a stream name to ID
    const url = new URL("/api/v1/get_stream_id", this.apiUrl);
    url.searchParams.set("stream", stream);
    const res = await fetch(url, {
      headers: { "Authorization": this.authHeader, "Accept": "application/json" }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Failed to resolve stream "${stream}": ${data.msg || res.statusText}`);
    }
    return data.stream_id;
  }

  async uploadFile(file) {
    // Accepts: {filename, content} where content is Buffer|Uint8Array|Blob|ReadableStream
    // or a plain path string (sync reads avoided; pass Buffers in production for perf).
    let filename, content;

    if (typeof file === "string") {
      // Path string – load with fs
      const fs = await import("node:fs/promises");
      const path = await import("node:path");
      filename = path.basename(file);
      content = await fs.readFile(file);
    } else {
      ({ filename, content } = file);
      if (!filename || !content) {
        throw new Error("uploadFile: each file needs { filename, content } or a filepath string.");
      }
    }

    const form = new FormData();
    // Node 18 has global Blob
    const blob = content instanceof Blob ? content : new Blob([content]);
    form.append("file", blob, filename);

    const res = await fetch(`${this.apiUrl}/api/v1/user_uploads`, {
      method: "POST",
      headers: { "Authorization": this.authHeader },
      body: form
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Upload failed for ${filename}: ${data.msg || res.statusText}`);
    }
    // API returns {uri:"/user_uploads/xxxx/filename.ext"}
    return data.uri;
  }

  /**
   * Send a markdown message to a Zulip stream (by id or name).
   * files: array of file paths OR {filename, content} items.
   * Returns the Zulip API JSON (e.g., { id: <message_id>, ... })
   */
  async sendMessage(stream, topic, markdown, files = []) {
    if (!topic) throw new Error("Zulip requires a topic for stream messages.");

    // 1. Get stream id
    const streamId = await this.getStreamId(stream);

    // 2. Upload files and collect URIs
    let fileLinks = "";
    if (files.length) {
      const uris = [];
      for (const f of files) {
        const uri = await this.uploadFile(f); // uploadFile uses FormData, no JSON
        uris.push(uri);
      }
      fileLinks = "\n\n" + uris.map(u => `[attachment](${u})`).join("\n");
    }

    // 3. Send the message (pure JSON body, not FormData!)
    const payload = new URLSearchParams();
    payload.set("type", "stream");               // <-- form fields, not JSON
    payload.set("to", String(streamId));         // for stream messages: a single id or name
    payload.set("topic", topic);
    payload.set("content", markdown + fileLinks);

    const res = await fetch(`${this.apiUrl}/api/v1/messages`, {
      method: "POST",
      headers: {
        "Authorization": this.authHeader,
        "Accept": "application/json",
        "Content-Type": "application/x-www-form-urlencoded; charset=utf-8"
      },
      body: payload.toString()
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.result === "error") {
      throw new Error(`Failed to send message: ${data.msg || res.statusText}`);
    }
    return data;
  }
}


export { ZulipConnector };

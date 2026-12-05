// A BFF can stream snapshots on the run URL or serve the standard JSON Run.
export async function* readRun(id, signal) {
  const url = "/v1/runs/" + encodeURIComponent(id);
  let streaming = true;
  const events = new Map();
  let lastSeq = 0;
  while (!signal.aborted) {
    let snapshot;
    try {
      const response = await fetch(
        !streaming && lastSeq ? url + "?after_seq=" + lastSeq : url,
        {
          headers: {
            Accept: streaming
              ? "application/x-ndjson, application/json;q=0.9"
              : "application/json",
          },
          credentials: "same-origin",
          cache: "no-store",
          signal,
        },
      );
      if ([429, 503].includes(response.status)) {
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.min(
              30000,
              Math.max(1, Number(response.headers.get("Retry-After")) || 2) *
                1000,
            ),
          ),
        );
        continue;
      }
      if (response.status === 406 && streaming) {
        streaming = false;
        continue;
      }
      if (!response.ok)
        throw Object.assign(new Error((await response.json()).code), {
          status: response.status,
        });
      if (
        response.headers.get("content-type")?.includes("application/x-ndjson")
      ) {
        const reader = response.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += value;
            const lines = buffer.split("\n");
            buffer = lines.pop();
            for (const line of lines) {
              if (!line.trim()) continue;
              snapshot = JSON.parse(line);
              for (const event of snapshot.events || [])
                events.set(event.seq, event);
              lastSeq = snapshot.last_seq ?? lastSeq;
              yield snapshot;
              if (!["QUEUED", "RUNNING"].includes(snapshot.run_state)) return;
            }
          }
        } finally {
          reader.releaseLock();
        }
        streaming = false;
      } else {
        streaming = false;
        snapshot = await response.json();
        for (const event of snapshot.events || []) events.set(event.seq, event);
        lastSeq = snapshot.last_seq ?? lastSeq;
        snapshot = {
          ...snapshot,
          events: [...events.values()].sort((a, b) => a.seq - b.seq),
        };

        yield snapshot;
        if (!["QUEUED", "RUNNING"].includes(snapshot.run_state)) return;
      }
    } catch (err) {
      if (!streaming || signal.aborted || err.status) throw err;
      streaming = false;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
}

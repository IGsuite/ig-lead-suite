# One shared pool and one processing service

The native Lead Suite and protected Command Center workspace use the same database and private Blob store. Owner Shared leads in Command Center has the same import and duplicate review screens; company-scoped staff remain restricted. Duplicate review requires the global owner scope, and writes additionally require a writable workspace grant.

Only the native project runs import workers and scheduled campaign dispatch. The embedded project retains `vercel.workspace.json` (no crons/queue consumers), `COMMAND_CENTER_ONLY=true` and `SENDING_ENABLED=false`. Its imports are saved as queued database checkpoints. The authenticated existing native minute heartbeat wakes queued imports and recovers stale checkpoints. It also resumes queued duplicate consolidation for completed/failed saved batches. It never restarts a failed file import automatically. Native uploads still enqueue immediately. Worker callbacks are rejected by the workspace guard as before.

The protected project needs the existing private Blob store connection on the server so files uploaded from either surface can be processed by the native worker. No Blob credential is exposed to the client: upload tokens remain uploader-prefix scoped and bounded. No second store, account, sending worker or campaign schedule is created.

CSV record parsing explicitly uses LF, matching the byte checkpoint scanner. This prevents a bare carriage return in a workbook cell from being auto-detected as a second CSV record. Quoted newlines, escaped quotes, UTF-8 checkpoints, CRLF rows and malformed-input checks remain covered by tests.

Publishing the protected workspace requires a deployment tree based on the same verified main source with only `vercel.json` replaced by the committed `vercel.workspace.json`; do not merge that deployment-only config into main.

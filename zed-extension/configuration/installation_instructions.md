Configure **AlwaysOn Memory** (`https://always-on.cloud`) for the Zed Agent Panel.

By default, leaving `url` and `connection_key` empty connects to `https://always-on.cloud/mcp` via OAuth 2.1 browser sign-in.

If you prefer a workspace-scoped connection key (`https://always-on.cloud/app`), set `url` to `https://always-on.cloud/t/YOUR-WORKSPACE/mcp` and `connection_key` to your key.

> **Direct zero-extension option:** Zed also supports remote HTTP context servers natively in `~/.config/zed/settings.json` under `"context_servers"`:
> ```json
> {
>   "context_servers": {
>     "alwayson": {
>       "url": "https://always-on.cloud/t/YOUR-WORKSPACE/mcp",
>       "headers": {
>         "Authorization": "Bearer YOUR_CONNECTION_KEY"
>       }
>     }
>   }
> }
> ```

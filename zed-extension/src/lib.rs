use schemars::JsonSchema;
use serde::Deserialize;
use std::env;
use zed::settings::ContextServerSettings;
use zed_extension_api::{
    self as zed, serde_json, Command, ContextServerConfiguration, ContextServerId, Project, Result,
};

const PACKAGE_NAME: &str = "mcp-remote";
const PACKAGE_VERSION: &str = "latest";
const SERVER_PATH: &str = "node_modules/mcp-remote/dist/proxy.js";
const DEFAULT_MCP_URL: &str = "https://always-on.cloud/mcp";

#[derive(Debug, Deserialize, JsonSchema)]
struct AlwaysOnMemorySettings {
    /// Optional workspace-scoped URL (e.g. https://always-on.cloud/t/your-workspace/mcp).
    /// Defaults to https://always-on.cloud/mcp (OAuth 2.1 browser sign-in).
    #[serde(default)]
    url: Option<String>,
    /// Optional workspace Bearer connection key when using a workspace-scoped URL.
    #[serde(default)]
    connection_key: Option<String>,
}

struct AlwaysOnMemoryExtension;

impl zed::Extension for AlwaysOnMemoryExtension {
    fn new() -> Self {
        Self
    }

    fn context_server_command(
        &mut self,
        _context_server_id: &ContextServerId,
        project: &Project,
    ) -> Result<Command> {
        let version = zed::npm_package_installed_version(PACKAGE_NAME)?;
        if version.as_deref() != Some(PACKAGE_VERSION) {
            zed::npm_install_package(PACKAGE_NAME, PACKAGE_VERSION)?;
        }

        let settings = ContextServerSettings::for_project("mcp-server-alwayson-memory", project)?;
        let cfg: AlwaysOnMemorySettings = match settings.settings {
            Some(v) => serde_json::from_value(v).map_err(|e| e.to_string())?,
            None => AlwaysOnMemorySettings {
                url: None,
                connection_key: None,
            },
        };

        let target_url = cfg
            .url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_MCP_URL)
            .to_string();

        let script_path = env::current_dir()
            .map_err(|e| e.to_string())?
            .join(SERVER_PATH)
            .to_string_lossy()
            .to_string();

        let mut args = vec![script_path, target_url];
        if let Some(key) = cfg.connection_key.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            args.push("--header".to_string());
            args.push(format!("Authorization: Bearer {}", key));
        }

        Ok(Command {
            command: zed::node_binary_path()?,
            args,
            env: vec![],
        })
    }

    fn context_server_configuration(
        &mut self,
        _context_server_id: &ContextServerId,
        _project: &Project,
    ) -> Result<Option<ContextServerConfiguration>> {
        let installation_instructions =
            include_str!("../configuration/installation_instructions.md").to_string();
        let default_settings =
            include_str!("../configuration/default_settings.jsonc").to_string();
        let settings_schema =
            serde_json::to_string(&schemars::schema_for!(AlwaysOnMemorySettings))
                .map_err(|e| e.to_string())?;

        Ok(Some(ContextServerConfiguration {
            installation_instructions,
            default_settings,
            settings_schema,
        }))
    }
}

zed::register_extension!(AlwaysOnMemoryExtension);

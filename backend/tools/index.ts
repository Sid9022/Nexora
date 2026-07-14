import { ToolRegistry } from './registry';
import { fileOpsTools } from './file_ops';
import { appControlTools } from './app_control';
import { inputControlTools } from './input_control';
import { browserControlTools } from './browser_control';
import { webResearchTools } from './web_research';
import { phoneBridgeTools } from './phone_bridge';
import { commsIntegrationsTools } from './comms_integrations';
import { codeAgentControlTools } from './code_agent_control';
import { systemOpsTools } from './system_ops';

export function buildToolRegistry(): ToolRegistry {
  const reg = new ToolRegistry();
  reg.bulkRegister([
    ...fileOpsTools,
    ...appControlTools,
    ...inputControlTools,
    ...browserControlTools,
    ...webResearchTools,
    ...phoneBridgeTools,
    ...commsIntegrationsTools,
    ...codeAgentControlTools,
    ...systemOpsTools,
  ]);
  return reg;
}

export { ToolRegistry };

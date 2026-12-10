// Export all PromptManager tools
export { ListPromptsTool } from './listPrompts';
export { GetPromptTool } from './getPrompt';
export { CreatePromptTool } from './createPrompt';
export { UpdatePromptTool } from './updatePrompt';
export { ArchivePromptTool } from './archivePrompt';
export { ListModelsTool } from './listModels';
export { ExecutePromptsTool } from './executePrompts';
export { buildGenerateImageDescription, GenerateImageTool } from './generateImage';
export { buildGenerateVideoDescription } from './generateVideo';
export { buildGenerateAudioDescription } from './generateAudio';
export { ListVoicesTool } from './listVoices';
export { GenerateAudioTool } from './generateAudio';
export { GenerateVideoTool } from './generateVideo';
export { CheckGeneratedArtifactTool } from './checkGeneratedArtifact';

// Subagent spawning supports chat and plugin-owned external API runtimes.
export { SubagentTool } from './subagent';

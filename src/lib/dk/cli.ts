import { renderCmsCommand } from './cms-cli.ts';
import {
  renderBuild,
  renderCheck,
  renderComponents,
  renderDiff,
  renderInit,
  renderPreview,
  renderProject,
  renderWatch,
  runWatchPass
} from './commands/components-project.ts';
import { renderAdd, renderFigma, renderImport } from './commands/ecosystem.ts';
import {
  renderContrast,
  renderDistinct,
  renderEase,
  renderGlass,
  renderJerk,
  renderLinebreak,
  renderOptical,
  renderPalette,
  renderPerfect,
  renderScale,
  renderTarget,
  renderText
} from './commands/foundations.ts';
import { CLI_COMMANDS, HELP, renderHelp } from './commands/help.ts';
import {
  renderAudit,
  renderCompose,
  renderFuture,
  renderLayout,
  renderSaliency
} from './commands/layout-audit.ts';
import {
  handleMcpMessage,
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_TOOLS,
  runMcpStdioServer
} from './commands/mcp.ts';
import {
  CliError,
  createNodeIO,
  parseArgs,
  type CliIO,
  type FlagMap,
  type ProofCommandResult
} from './commands/shared.ts';

export {
  CLI_COMMANDS,
  HELP,
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_TOOLS,
  handleMcpMessage,
  parseArgs,
  runMcpStdioServer,
  runWatchPass
};
export type { CliIO, FlagMap };

export async function runCli(argv: string[], io: CliIO = createNodeIO()): Promise<number> {
  const { command, flags, positional } = parseArgs(argv);

  if (flags.help || flags.h || !command) {
    io.stdout(renderHelp(command ?? undefined, io.executableName));
    return 0;
  }

  try {
    if (command === 'mcp') {
      await runMcpStdioServer();
      return 0;
    }

    let output: string;
    let proof: ProofCommandResult | undefined;
    switch (command) {
      case 'init':
        output = await renderInit(flags, io);
        break;
      case 'build':
        output = await renderBuild(flags, io);
        break;
      case 'watch':
        output = await renderWatch(flags, io);
        break;
      case 'check':
        proof = await renderCheck(flags, io);
        output = proof.output;
        break;
      case 'diff':
        proof = await renderDiff(flags, positional, io);
        output = proof.output;
        break;
      case 'preview':
        output = await renderPreview(flags, io);
        break;
      case 'add':
        output = await renderAdd(flags, positional, io);
        break;
      case 'import':
        output = await renderImport(flags, positional, io);
        break;
      case 'figma':
        proof = await renderFigma(flags, positional, io);
        output = proof.output;
        break;
      case 'project':
        proof = await renderProject(flags, positional, io);
        output = proof.output;
        break;
      case 'components':
        proof = await renderComponents(flags, positional);
        output = proof.output;
        break;
      case 'perfect':
        proof = renderPerfect(flags);
        output = proof.output;
        break;
      case 'palette':
        output = renderPalette(flags, positional);
        break;
      case 'distinct':
        output = await renderDistinct(flags, positional, io);
        break;
      case 'contrast':
        output = renderContrast(flags, positional);
        break;
      case 'glass':
        output = renderGlass(flags);
        break;
      case 'layout':
        output = await renderLayout(flags, io);
        break;
      case 'compose':
        output = await renderCompose(flags, io);
        break;
      case 'scale':
        output = renderScale(flags);
        break;
      case 'optical':
        output = renderOptical(flags, positional);
        break;
      case 'ease':
        output = renderEase(flags);
        break;
      case 'jerk':
        output = renderJerk(flags);
        break;
      case 'typeset':
      case 'text':
        output = renderText(flags);
        break;
      case 'linebreak':
        output = await renderLinebreak(flags, positional, io);
        break;
      case 'audit':
        proof = await renderAudit(flags, io);
        output = proof.output;
        break;
      case 'target':
        output = renderTarget(flags);
        break;
      case 'saliency':
        output = await renderSaliency(flags, io);
        break;
      case 'future':
        output = await renderFuture(flags, positional, io);
        break;
      case 'cms':
        output = await renderCmsCommand(flags, positional, io);
        break;
      default:
        throw new CliError(`Unknown command: ${command}`, 'main');
    }

    io.stdout(output);
    if (flags.strict && proof && !proof.pass) {
      io.stderr(
        `dk ${command}: strict verification failed\n${proof.reasons.map((reason) => `  - ${reason}`).join('\n')}`
      );
      return 1;
    }
    return 0;
  } catch (error) {
    const cliLikeError =
      error instanceof CliError ||
      (error &&
        typeof error === 'object' &&
        'message' in error &&
        'helpCommand' in error &&
        typeof (error as { message?: unknown }).message === 'string');

    if (cliLikeError) {
      const message = (error as { message: string }).message;
      const helpCommand = (error as { helpCommand?: string }).helpCommand;
      io.stderr(message);
      const help = renderHelp(helpCommand, io.executableName);
      io.stderr(help);
      return 1;
    }

    io.stderr(error instanceof Error ? error.message : 'Unknown CLI failure');
    return 1;
  }
}

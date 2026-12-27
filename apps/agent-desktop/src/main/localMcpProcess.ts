/** Starts and stops the program behind a local MCP server, never through a shell. */
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';

/**
 * On Windows `npx` is a batch file, which only a shell can start, and a shell would read the arguments as commands.
 * So this starts what that file starts: npm's own script, with the Node beside it.
 */
function programToRun(command: string, args: string[]): [string, string[]] {
  if (process.platform !== 'win32' || command.trim().toLowerCase() !== 'npx') return [command, args];
  for (const dir of (process.env.PATH ?? '').replace(/"/g, '').split(path.delimiter)) {
    const script = path.join(dir, 'node_modules', 'npm', 'bin', 'npx-cli.js');
    if (!path.isAbsolute(dir) || !existsSync(script)) continue;
    const node = path.join(dir, 'node.exe');
    return [existsSync(node) ? node : 'node', [script, ...args]];
  }
  return [command, args];
}

export function startLocalProcess(command: string, args: string[], env: NodeJS.ProcessEnv): ChildProcessWithoutNullStreams {
  const [program, programArgs] = programToRun(command, args);
  const child = spawn(program, programArgs, { shell: false, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env });
  // Servers log here: left unread, the pipe fills up and the server stops.
  child.stderr.resume();
  // A server that leaves in the middle of a message is reported by its exit, not by a crash of the app.
  child.stdin.on('error', () => {});
  return child;
}

/** `npx` and `uvx` run the server as a child of their own, which Windows leaves running when only they are stopped. */
export function stopLocalProcess(child: ChildProcessWithoutNullStreams): void {
  if (process.platform !== 'win32' || !child.pid || child.exitCode !== null) {
    child.kill();
    return;
  }
  const taskkill = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
  spawn(taskkill, ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill());
}

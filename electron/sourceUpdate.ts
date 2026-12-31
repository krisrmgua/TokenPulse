// Updates an app that was built on this Mac: builds the newest tagged version from its Git repository, then swaps the app
// and reopens it. Packaged builds made elsewhere carry no source, so they never use this.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { UpdateProgress } from "./types";

const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const BUILD_TIMEOUT_MS = 30 * 60 * 1000;
const APP_NAME = "TokenPulse.app";

export interface Source { url: string; commit: string }

/** Where this build came from. A URL with a password in it is never accepted. */
export function readSource(meta: { updateSource?: unknown; updateCommit?: unknown }): Source | null {
  const url = meta.updateSource, commit = meta.updateCommit;
  if (typeof url !== "string" || typeof commit !== "string" || !/^[0-9a-f]{40}$/.test(commit)) return null;
  if (!/^(?:https:\/\/[^@\s]+|ssh:\/\/[^:\s]+(?::\d+)?\/\S+|[\w.-]+@[\w.-]+:\S+)$/.test(url)) return null;
  return { url, commit };
}

/** The .app folder that holds this executable, or null outside an app bundle. */
export function bundlePath(executable: string): string | null {
  const bundle = path.resolve(executable, "..", "..", "..");
  return bundle.endsWith(".app") ? bundle : null;
}

/** PATH for the tools the app starts itself (git, npm). A Finder-launched app gets a bare PATH, so the usual folders are added. */
export function commandPath(): string {
  const home = os.homedir();
  const dirs = [
    ...(process.env.PATH ?? "").split(path.delimiter),
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    "/usr/local/bin",
    path.join(home, ".local", "bin"),
    path.join(home, "bin"),
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ];
  return [...new Set(dirs.filter(Boolean))].join(path.delimiter);
}

export interface SourceUpdateOptions {
  source: Source;
  /** The installed .app folder that will be replaced. */
  bundle: string;
  version: string;
  /** Folder with update-build.sh and update-swap.sh. */
  scripts: string;
  /** Per-user data folder; the update works in its `update` subfolder. */
  dataDir: string;
}

export class SourceUpdate {
  private current: UpdateProgress | null = null;
  private build: ChildProcess | null = null;
  private readonly dir: string;

  constructor(
    private readonly options: SourceUpdateOptions,
    private readonly host: { quit(): void },
    private readonly onChange: () => void,
  ) {
    this.dir = path.join(options.dataDir, "update");
  }

  get state(): UpdateProgress | null { return this.current; }

  private set(next: UpdateProgress): void {
    this.current = next;
    this.onChange();
  }

  /** Tells a waiting swap that this version started, and picks up why an earlier update was undone. */
  started(): void {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(this.dir, "started"), this.options.version, { mode: 0o600 });
    const failed = path.join(this.dir, "failed");
    try {
      const message = fs.readFileSync(failed, "utf8").trim().slice(0, 200);
      fs.rmSync(failed, { force: true });
      if (message) this.set({ state: "failed", version: "", message });
    } catch { /* No earlier failure. */ }
  }

  /** Stops a running build with everything it started. */
  stop(): void {
    if (this.build?.pid) try { process.kill(-this.build.pid, "SIGTERM"); } catch { /* It ended already. */ }
  }

  async run(version: string): Promise<void> {
    if (!VERSION.test(version)) {
      this.set({ state: "failed", version, message: "Invalid version." });
      return;
    }
    if (this.current && this.current.state !== "failed") return;
    this.set({ state: "building", version });
    try {
      fs.accessSync(path.dirname(this.options.bundle), fs.constants.W_OK);
      const work = path.join(this.dir, "work");
      await this.compile(version, work);
      this.set({ state: "installing", version });
      const swap = spawn("/bin/bash", [this.script("update-swap.sh"), String(process.pid), path.join(work, APP_NAME),
        this.options.bundle, this.dir, version], { cwd: this.dir, env: this.env(), detached: true, stdio: "ignore" });
      await new Promise<void>((resolve, reject) => { swap.once("spawn", resolve); swap.once("error", reject); });
      swap.unref();
      this.host.quit();
    } catch (error) {
      this.set({ state: "failed", version, message: error instanceof Error ? error.message : "The update failed." });
    }
  }

  private env(): NodeJS.ProcessEnv {
    return { ...process.env, PATH: commandPath() };
  }

  /**
   * Copies a script out of the app bundle into the update folder and returns its path. bash can read a file on disk,
   * but not one inside app.asar, so the text is copied with fs, which can read the archive.
   */
  private script(name: string): string {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const target = path.join(this.dir, name);
    fs.writeFileSync(target, fs.readFileSync(path.join(this.options.scripts, name), "utf8"), { mode: 0o600 });
    return target;
  }

  private async compile(version: string, work: string): Promise<void> {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const logFile = path.join(this.dir, "build.log");
    const log = fs.openSync(logFile, "w", 0o600);
    try {
      const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
        const child = this.build = spawn("/bin/bash", [this.script("update-build.sh"), this.options.source.url, version, work,
          this.options.source.commit], { cwd: this.dir, env: this.env(), stdio: ["ignore", log, log], detached: true });
        const timer = setTimeout(() => this.stop(), BUILD_TIMEOUT_MS);
        child.once("error", (error) => { clearTimeout(timer); reject(error); });
        child.once("close", (code, signal) => { clearTimeout(timer); resolve({ code, signal }); });
      });
      if (exit.code === 0) return;
      // Record how the build ended, so a build that dies without an UPDATE-ERROR line still leaves a trace in build.log.
      fs.writeSync(log, `\nbuild ended: exit ${exit.code ?? "none"}${exit.signal ? `, signal ${exit.signal}` : ""}\n`);
    } finally {
      this.build = null;
      fs.closeSync(log);
    }
    const reason = /^UPDATE-ERROR: (.+)$/m.exec(fs.readFileSync(logFile, "utf8"))?.[1];
    fs.rmSync(work, { recursive: true, force: true });
    throw new Error(reason ?? "The build stopped before it finished.");
  }
}

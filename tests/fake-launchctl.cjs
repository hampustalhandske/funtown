// A stand-in for macOS's `launchctl`, run as `node fake-launchctl.cjs <state folder> <launchctl arguments>` by the
// small `launchctl` shell script that FakeLaunchctl writes (so it works with a PATH that has no `node`). State lives in files in the state folder:
//   calls.jsonl (one line per call: its argv and whether the job was loaded when it came), loaded (the
//   job is loaded while the file exists), bootout-delay (ms a `bootout` leaves the job loaded after it has returned,
//   as launchd does while the job exits), bootstrap-fail (makes `bootstrap` fail).
// `print` exits 0 while the job is loaded and 113 with "Could not find service" when not; `bootout` returns at
// once and clears the flag after the delay (exit 3 when not loaded); `bootstrap` sets it (exit 5 when loaded).
const fs = process.getBuiltinModule("fs");
const path = process.getBuiltinModule("path");
const cp = process.getBuiltinModule("child_process");

const dir = process.argv[2];
const file = (n) => path.join(dir, n);
const loaded = fs.existsSync(file("loaded"));
const argv = process.argv.slice(3);
fs.appendFileSync(file("calls.jsonl"), `${JSON.stringify({ argv, loaded })}\n`);

const fail = (code, message) => {
  process.stderr.write(`${message}\n`);
  process.exit(code);
};

if (argv[0] === "print") {
  if (!loaded) fail(113, `Could not find service "${argv[1].split("/").pop()}" in domain for user gui: 501`);
  process.stdout.write(`${argv[1]} = {\n\tstate = running\n}\n`);
} else if (argv[0] === "bootout") {
  if (!loaded) fail(3, "Boot-out failed: 3: No such process");
  const delay = fs.existsSync(file("bootout-delay")) ? Number(fs.readFileSync(file("bootout-delay"), "utf8")) : 0;
  if (delay > 0) {
    const clear = `setTimeout(() => require("fs").rmSync(${JSON.stringify(file("loaded"))}, { force: true }), ${delay})`;
    cp.spawn(process.execPath, ["-e", clear], { detached: true, stdio: "ignore" }).unref();
  } else fs.rmSync(file("loaded"), { force: true });
} else if (argv[0] === "bootstrap") {
  if (fs.existsSync(file("bootstrap-fail"))) fail(5, "Bootstrap failed: 5: Input/output error");
  if (loaded) fail(5, "Bootstrap failed: 5: Input/output error");
  fs.writeFileSync(file("loaded"), "");
} else {
  fail(64, `fake launchctl: unknown command ${argv[0]}`);
}

#!/usr/bin/env node
// Gate de pré-production. Aucune dépendance. Principe : tout ce qui n'est pas prouvé conforme bloque.
// Usage : node security/gate.mjs preprod
//         node security/gate.mjs pr        (scanners seuls : ne vaut PAS autorisation de déploiement)
//         node security/gate.mjs deploy -- <commande de déploiement>
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_POLICY = {
  checks: { sast: true, secrets: true, dependencies: true, iac: true, dast: true, audit: true },
  disabled_reasons: {},
  audit_max_age_days: 30,
  semgrep_configs: ["p/default"],
  sensitive_paths: [
    "auth", "login", "session", "token", "permission", "rbac", "role", "guard", "middleware", "polic",
    "payment", "billing", "stripe", "webhook", "(^|/)api/", "route", "controller", "resolver",
    "prisma/", "migration", "schema", "model", "Dockerfile", "compose", "\\.github/", "package(-lock)?\\.json$",
    "pnpm-lock", "yarn\\.lock", "bun\\.lock", "requirements", "pyproject", "\\.env",
  ],
};

const MAX_EXCEPTION_DAYS = 180;
const day = 86400000;

// --- évaluation pure -------------------------------------------------------

function validDecision(d, now) {
  if (!d || !d.approved_by || !d.reason || !d.expires) return false;
  const exp = Date.parse(d.expires);
  return Number.isFinite(exp) && exp >= now && exp - now <= MAX_EXCEPTION_DAYS * day;
}

export function evaluate({ policy, checks, findings, audit, decisions = [], now = Date.now() }) {
  const blockers = [];
  const followUps = [];
  const accepted = [];
  const byId = (id) => decisions.filter((d) => d.id === id && validDecision(d, now));
  const take = (id, kinds) => byId(id).find((d) => kinds.includes(d.decision));

  // 1. Complétude : chaque contrôle requis doit avoir réellement tourné.
  for (const name of Object.keys(DEFAULT_POLICY.checks)) {
    if (policy.checks?.[name] === false) {
      if (!policy.disabled_reasons?.[name]) blockers.push(`INCOMPLET ${name} : désactivé sans justification (disabled_reasons)`);
      else accepted.push(`contrôle ${name} désactivé : ${policy.disabled_reasons[name]}`);
      continue;
    }
    const c = checks[name];
    if (!c || c.status !== "ran") blockers.push(`INCOMPLET ${name} : ${c?.detail ?? "non exécuté"}`);
  }

  // 2. Résultats des scanners.
  for (const f of findings) {
    const label = `${f.severity.toUpperCase()} ${f.id}${f.title ? ` — ${f.title}` : ""}`;
    if (f.severity === "informational") continue;
    if (f.severity === "low") { followUps.push(label); continue; }
    const kinds = f.severity === "medium" ? ["false_positive", "accept_risk"] : ["false_positive"];
    const d = take(f.id, kinds);
    if (d) accepted.push(`${label} [${d.decision} par ${d.approved_by}, expire ${d.expires}]`);
    else blockers.push(label);
  }

  // 3. Audit de sécurité.
  if (policy.checks?.audit !== false && audit) {
    if (audit.run_status !== "complete") blockers.push(`AUDIT incomplet : run_status=${audit.run_status ?? "absent"}`);
    if (!["standard", "deep"].includes(audit.profile)) blockers.push(`AUDIT partiel : profil ${audit.profile ?? "absent"} (standard ou deep exigé)`);
    if (audit.scope !== "full") blockers.push(`AUDIT partiel : scope=${audit.scope ?? "absent"}`);
    const age = (now - Date.parse(audit.completed_at)) / day;
    if (!Number.isFinite(age) || age < -1) blockers.push("AUDIT : completed_at invalide");
    else if (age > policy.audit_max_age_days) blockers.push(`AUDIT périmé : ${Math.floor(age)} jours (max ${policy.audit_max_age_days})`);
    for (const p of audit.stale_paths ?? []) blockers.push(`AUDIT périmé : fichier sensible modifié depuis l'audit : ${p}`);
    for (const p of audit.problems ?? []) blockers.push(`AUDIT : ${p}`);

    const units = audit.coverage ?? [];
    if (units.length === 0) blockers.push("AUDIT incomplet : registre de couverture vide");
    const open = units.filter((u) => !["covered", "candidate", "not_applicable"].includes(u.status));
    if (open.length) blockers.push(`AUDIT incomplet : ${open.length} unité(s) de couverture non traitée(s)`);
    const known = new Set((audit.findings ?? []).map((f) => f.fingerprint));
    for (const u of units.filter((x) => x.status === "candidate")) {
      for (const fp of u.result_fingerprints ?? []) {
        if (!known.has(fp)) blockers.push(`AUDIT incomplet : candidat sans verdict ${fp}`);
      }
    }

    for (const f of audit.findings ?? []) {
      const id = `audit:${f.fingerprint}`;
      if (f.verdict === "rejected") continue;
      if (f.verdict === "needs_validation") {
        const d = take(id, ["reviewed"]);
        if (d && ["medium", "low", "informational"].includes(d.potential)) accepted.push(`NEEDS_VALIDATION ${id} examiné (potentiel ${d.potential}) par ${d.approved_by}`);
        else blockers.push(`NEEDS_VALIDATION ${id} : ${d ? `potentiel ${d.potential ?? "non renseigné"}, à valider avant autorisation` : "non examiné"}`);
        continue;
      }
      if (f.verdict !== "confirmed") { blockers.push(`AUDIT : verdict inconnu pour ${id}`); continue; }
      const sev = f.severity?.overall_severity;
      const label = `${String(sev).toUpperCase()} ${id} — ${f.title ?? ""}`;
      const fixed = take(id, ["fixed"]);
      const retested = fixed && fixed.fixed_in && fixed.retest && fixed.fixed_by && fixed.verified_by &&
        fixed.fixed_by !== fixed.verified_by && audit.fixed_commits?.includes(fixed.fixed_in);
      if (retested) { accepted.push(`${label} [corrigé ${fixed.fixed_in.slice(0, 8)}, retest par ${fixed.verified_by}]`); continue; }
      if (sev === "informational") continue;
      if (sev === "low") { followUps.push(label); continue; }
      const risk = sev === "medium" && take(id, ["accept_risk"]);
      if (risk) accepted.push(`${label} [risque accepté par ${risk.approved_by}, expire ${risk.expires}]`);
      else blockers.push(label);
    }
  }

  return { passed: blockers.length === 0, blockers, followUps, accepted };
}

// --- normalisation des scanners -------------------------------------------

const cvssSeverity = (n) => (!Number.isFinite(n) ? "medium" : n >= 9 ? "critical" : n >= 7 ? "high" : n >= 4 ? "medium" : "low");
const rel = (root, p) => path.relative(root, path.resolve(root, p)).split(path.sep).join("/");

export function parseSemgrep(json, root) {
  const map = { CRITICAL: "critical", ERROR: "high", HIGH: "high", WARNING: "medium", MEDIUM: "medium", INFO: "low", LOW: "low" };
  return json.results.map((r) => ({
    id: `semgrep:${r.check_id}:${rel(root, r.path)}:${r.start.line}`,
    severity: map[r.extra.severity] ?? "medium",
  }));
}

export function parseGitleaks(json, root) {
  return json.map((r) => ({ id: `gitleaks:${r.RuleID}:${rel(root, r.File)}:${r.StartLine}`, severity: "critical", title: "secret détecté" }));
}

export function parseOsv(json) {
  const out = [];
  for (const result of json.results ?? []) {
    for (const p of result.packages ?? []) {
      for (const g of p.groups ?? []) {
        const malicious = g.ids.some((i) => i.startsWith("MAL-"));
        out.push({
          id: `osv:${g.ids[0]}:${p.package.name}@${p.package.version}`,
          severity: malicious ? "critical" : cvssSeverity(parseFloat(g.max_severity)),
        });
      }
    }
  }
  return out;
}

export function parseTrivy(json) {
  const map = { CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low", UNKNOWN: "medium" };
  return (json.Results ?? []).flatMap((r) =>
    (r.Misconfigurations ?? []).filter((m) => m.Status !== "PASS").map((m) => ({
      id: `trivy:${m.ID}:${r.Target}:${m.CauseMetadata?.StartLine ?? 0}`,
      severity: map[m.Severity] ?? "medium",
      title: m.Title,
    })));
}

export function parseZap(json) {
  const map = { 3: "high", 2: "medium", 1: "low", 0: "informational" };
  return (json.site ?? []).flatMap((s) => (s.alerts ?? []).map((a) => ({
    id: `zap:${a.pluginid}`, severity: map[a.riskcode] ?? "medium", title: a.name ?? a.alert,
  })));
}

// Le code de sortie de Schemathesis confond échecs et erreurs : seul le JUnit les distingue.
export function parseSchemathesis(xml) {
  const head = /<testsuites [^>]*>/.exec(xml)?.[0] ?? "";
  const count = (n) => Number(new RegExp(` ${n}="([0-9]+)"`).exec(head)?.[1] ?? NaN);
  const [tests, errors, failures] = ["tests", "errors", "failures"].map(count);
  if (!(tests > 0) || errors !== 0 || !Number.isInteger(failures)) throw new Error("Schemathesis incomplet ou en erreur");
  return failures ? [{ id: "schemathesis:failures", severity: "medium", title: `${failures} opération(s) en échec` }] : [];
}

// --- exécution -------------------------------------------------------------

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""));

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000,
    env: { ...process.env, PYTHONUTF8: "1" },
  });
  return { code: r.status, missing: r.error?.code === "ENOENT", stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

const git = (root, ...args) => run("git", args, root);
const lines = (s) => s.split(/\r?\n/).filter(Boolean);

function scanner(name, tool, args, root, okCodes, reportFile, parse) {
  fs.rmSync(reportFile, { force: true });
  const r = run(tool, args, root);
  if (r.missing) return { check: { status: "error", detail: `${tool} introuvable` }, findings: [] };
  if (!okCodes.includes(r.code)) return { check: { status: "error", detail: `${tool} a échoué (code ${r.code})` }, findings: [] };
  try {
    return { check: { status: "ran" }, findings: parse(readJson(reportFile)) };
  } catch (e) {
    return { check: { status: "error", detail: `${tool} : rapport illisible (${e.message})` }, findings: [] };
  }
}

function runScanners(root, policy, outDir) {
  const checks = {};
  const findings = [];
  const add = (name, res) => { checks[name] = res.check; findings.push(...res.findings); };
  const out = (f) => path.join(outDir, f);
  const empty = out("empty");
  fs.writeFileSync(empty, "");
  const gitleaksConfig = out("gitleaks.toml");
  fs.writeFileSync(gitleaksConfig, "[extend]\nuseDefault = true\n");
  const enabled = (n) => policy.checks?.[n] !== false;

  if (enabled("sast")) {
    const configs = policy.semgrep_configs.flatMap((c) => ["--config", c]);
    if (fs.existsSync(path.join(root, "security", "semgrep.yml"))) configs.push("--config", "security/semgrep.yml");
    add("sast", scanner("sast", "semgrep",
      ["scan", ...configs, "--metrics=off", "--disable-nosem", "--json", `--output=${out("semgrep.json")}`,
        "--exclude=security/out", "--exclude=security/audit", "--exclude=gate.mjs", "."],
      root, [0], out("semgrep.json"), (j) => {
        const fatal = (j.errors ?? []).filter((e) => e.level === "error");
        if (fatal.length) throw new Error(`${fatal.length} erreur(s) d'analyse`);
        return parseSemgrep(j, root);
      }));
  }
  if (enabled("secrets")) {
    add("secrets", scanner("secrets", "gitleaks",
      ["git", "--config", gitleaksConfig, "--gitleaks-ignore-path", empty, "--ignore-gitleaks-allow", "--redact=100",
        "--exit-code", "0", "--report-format", "json", "--report-path", out("gitleaks.json"), "."],
      root, [0], out("gitleaks.json"), (j) => parseGitleaks(j, root)));
    if (git(root, "rev-parse", "--is-shallow-repository").stdout.trim() === "true") {
      checks.secrets = { status: "error", detail: "clone superficiel : historique incomplet (fetch-depth: 0)" };
    }
  }
  if (enabled("dependencies")) {
    const tracked = lines(git(root, "ls-files").stdout);
    const manifests = tracked.filter((f) => /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile)$/.test(f));
    const locks = tracked.filter((f) => /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock|requirements[^/]*\.txt|poetry\.lock|uv\.lock|Pipfile\.lock)$/.test(f));
    if (manifests.length && !locks.length) {
      checks.dependencies = { status: "error", detail: "manifeste sans lockfile suivi par git" };
    } else if (!manifests.length && !locks.length) {
      checks.dependencies = { status: "ran", detail: "aucun manifeste" };
    } else {
      // --lockfile explicite : évite qu'un lockfile soit ignoré en silence.
      add("dependencies", scanner("dependencies", "osv-scanner",
        ["scan", "source", `--config=${empty}`, "--format=json", `--output-file=${out("osv.json")}`,
          ...locks.map((l) => `--lockfile=${l}`)],
        root, [0, 1], out("osv.json"), parseOsv));
    }
  }
  if (enabled("iac")) {
    add("iac", scanner("iac", "trivy",
      ["config", "--format", "json", "--output", out("trivy.json"), "--ignorefile", empty, "--exit-code", "0",
        "--skip-dirs", "**/node_modules", "--skip-dirs", "security/out", "."],
      root, [0], out("trivy.json"), parseTrivy));
  }
  return { checks, findings };
}

// Les mécanismes de mise sous silence propres aux outils exigent une décision explicite.
function suppressions(root) {
  const found = [];
  for (const f of lines(git(root, "ls-files").stdout)) {
    if (f.startsWith("security/")) continue;
    if (/(^|\/)\.semgrepignore$/.test(f)) found.push({ id: `suppression:${f}`, severity: "medium", title: "fichier d'exclusion SAST" });
  }
  const g = git(root, "grep", "-nIE", "(trivy|tfsec|checkov):(ignore|skip)", "--", ".", ":!security", ":!*.md");
  for (const l of lines(g.stdout)) {
    const [file, line] = l.split(":");
    found.push({ id: `suppression:${file}:${line}`, severity: "medium", title: "directive d'exclusion IaC" });
  }
  return found;
}

function runDast(root, policy, head) {
  if (policy.checks?.dast === false) return { check: undefined, findings: [] };
  const dir = path.join(root, "security", "dast-input");
  const fail = (detail) => ({ check: { status: "error", detail }, findings: [] });
  try {
    const meta = readJson(path.join(dir, "meta.json"));
    if (meta.commit !== head) return fail("résultats DAST d'un autre commit");
    if (meta.authorized !== true || !meta.target) return fail("cible DAST non déclarée comme autorisée");
    const findings = parseZap(readJson(path.join(dir, "zap.json")));
    if (meta.openapi !== false) {
      findings.push(...parseSchemathesis(fs.readFileSync(path.join(dir, "schemathesis.xml"), "utf8")));
    }
    return { check: { status: "ran" }, findings };
  } catch (e) {
    return fail(`résultats DAST absents ou incomplets (security/dast-input/ : meta.json, zap.json, schemathesis.xml) ${e.code ?? e.message}`);
  }
}

export function runValidators(skillDir, auditDir) {
  const problems = [];
  const pairs = [["validate-findings.cjs", "findings.json"], ["validate-coverage-ledger.cjs", "coverage-ledger.json"]];
  for (const [script, file] of pairs) {
    let r;
    if (!fs.existsSync(path.join(skillDir, script))) { problems.push(`validateur Cloudflare introuvable : ${script}`); continue; }
    if (process.platform === "win32") {
      // Les validateurs refusent toute entrée sous Windows : conteneur Linux sans réseau.
      r = run("docker", ["run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges", "--memory", "512m", "--cpus", "1", "--pids-limit", "100",
        "-v", `${skillDir}:/skill:ro`, "-v", `${auditDir}:/in:ro`, "node:24-alpine", "node", `/skill/${script}`, `/in/${file}`]);
    } else {
      r = run(process.execPath, [path.join(skillDir, script), path.join(auditDir, file)]);
    }
    if (r.code !== 0) problems.push(`${script} a échoué sur ${file} : ${lines([r.stderr, r.stdout].join(String.fromCharCode(10)))[0] ?? "aucun détail"}`);
  }
  return problems;
}

function loadAudit(root, policy, head, decisions) {
  const dir = path.join(root, "security", "audit");
  let audit, findings, coverage;
  try {
    audit = readJson(path.join(dir, "audit.json"));
    findings = readJson(path.join(dir, "findings.json"));
    coverage = readJson(path.join(dir, "coverage-ledger.json"));
  } catch {
    return { check: { status: "error", detail: "aucun audit publié dans security/audit/ (audit.json, findings.json, coverage-ledger.json)" } };
  }
  const problems = [];
  const stale = [];
  const ref = String(audit.source_ref ?? "");
  if (!/^[0-9a-f]{40}$/.test(ref) || git(root, "merge-base", "--is-ancestor", ref, head).code !== 0) {
    problems.push("source_ref absent de l'historique du commit à déployer");
  } else {
    const res = [...policy.sensitive_paths].map((p) => new RegExp(p, "i"));
    for (const f of lines(git(root, "diff", "--name-only", "--no-renames", ref, head).stdout)) {
      if (!f.startsWith("security/audit/") && f !== "security/decisions.json" && (f.startsWith("security/") || res.some((r) => r.test(f)))) stale.push(f);
    }
  }
  for (const r of ["REPORT.md", "FINDINGS-DETAIL.md", "NEEDS-VALIDATION.md", "architecture.md"]) {
    if (!fs.existsSync(path.join(dir, r))) problems.push(`livrable manquant : ${r}`);
  }
  const skillDir = process.env.SECURITY_AUDIT_SKILL_DIR ?? path.join(os.homedir(), ".claude", "skills", "security-audit");
  problems.push(...runValidators(skillDir, dir));

  // Un finding publié ne disparaît jamais.
  const current = new Set(findings.map((f) => f.fingerprint));
  const history = lines(git(root, "log", "--format=%H", "--", "security/audit/findings.json").stdout);
  const lost = new Set();
  for (const c of history) {
    try {
      for (const f of JSON.parse(git(root, "show", `${c}:security/audit/findings.json`).stdout)) {
        if (!current.has(f.fingerprint)) lost.add(f.fingerprint);
      }
    } catch { /* version supprimée ou illisible */ }
  }
  for (const fp of lost) problems.push(`finding supprimé de findings.json : ${fp}`);

  const fixedCommits = decisions.filter((d) => d.decision === "fixed" && d.fixed_in)
    .map((d) => d.fixed_in).filter((c) => /^[0-9a-f]{7,40}$/.test(c) && git(root, "merge-base", "--is-ancestor", c, head).code === 0);

  return {
    check: { status: "ran" },
    audit: { ...audit, findings, coverage, problems, stale_paths: stale.slice(0, 20), fixed_commits: fixedCommits },
  };
}

function preprod(root, prOnly = false) {
  const head = git(root, "rev-parse", "HEAD").stdout.trim();
  if (!head) throw new Error("dépôt git avec au moins un commit requis");
  const outDir = path.join(root, "security", "out");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const policyFile = path.join(root, "security", "policy.json");
  const user = fs.existsSync(policyFile) ? readJson(policyFile) : {};
  const policy = { ...DEFAULT_POLICY, ...user, checks: { ...DEFAULT_POLICY.checks, ...user.checks } };
  if (prOnly) {
    for (const name of ["audit", "dast"]) {
      policy.checks[name] = false;
      policy.disabled_reasons = { ...policy.disabled_reasons, [name]: "mode pr : contrôlé avant déploiement" };
    }
  }
  const decisionsFile = path.join(root, "security", "decisions.json");
  const decisions = fs.existsSync(decisionsFile) ? readJson(decisionsFile) : [];

  const dirty = lines(git(root, "status", "--porcelain", "--untracked-files=all").stdout)
    .filter((l) => !/security\/(out|dast-input)\//.test(l));

  const { checks, findings } = runScanners(root, policy, outDir);
  const dast = runDast(root, policy, head);
  if (dast.check) checks.dast = dast.check;
  findings.push(...dast.findings, ...suppressions(root));
  let audit;
  if (policy.checks.audit !== false) {
    const a = loadAudit(root, policy, head, decisions);
    checks.audit = a.check;
    audit = a.audit;
  }

  const result = evaluate({ policy, checks, findings, audit, decisions });
  if (dirty.length) {
    result.blockers.unshift(`INCOMPLET : ${dirty.length} modification(s) non commitée(s)`);
    result.passed = false;
  }
  const section = (title, items) => `## ${title} (${items.length})\n${items.map((i) => `- ${i}`).join("\n") || "- aucun"}\n`;
  const md = [
    prOnly
      ? `# Contrôle de PR (scanners seuls, ne vaut pas autorisation de déploiement) : ${result.passed ? "RÉUSSI" : "BLOQUÉ"}`
      : `# Gate de pré-production : ${result.passed ? "AUTORISÉ" : "BLOQUÉ"}`,
    `Commit : ${head}`,
    `Contrôles : ${Object.entries(checks).map(([k, v]) => `${k}=${v.status}`).join(", ")}`,
    "",
    section("Points bloquants", result.blockers),
    section("Exceptions et décisions appliquées", result.accepted),
    section("Suivi (LOW)", result.followUps),
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "gate-report.md"), md);
  fs.writeFileSync(path.join(outDir, "gate-report.json"), JSON.stringify({ commit: head, checks, ...result }, null, 2));
  console.log(md);
  return result.passed;
}

function main(argv) {
  const [command, ...rest] = argv;
  const top = run("git", ["rev-parse", "--show-toplevel"], process.cwd()).stdout.trim();
  const root = path.resolve(top || process.cwd());
  if (command === "preprod" && rest.length === 0) return preprod(root) ? 0 : 1;
  if (command === "pr" && rest.length === 0) return preprod(root, true) ? 0 : 1;
  if (command === "deploy" && rest[0] === "--" && rest.length > 1) {
    if (!preprod(root)) { console.error("Déploiement REFUSÉ par le gate."); return 1; }
    const r = spawnSync(rest[1], rest.slice(2), { cwd: root, stdio: "inherit" });
    return r.status ?? 2;
  }
  console.error("Usage : gate.mjs preprod | gate.mjs pr | gate.mjs deploy -- <commande>");
  return 2;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`Gate en erreur (déploiement non autorisé) : ${e.message}`);
    process.exitCode = 2;
  }
}

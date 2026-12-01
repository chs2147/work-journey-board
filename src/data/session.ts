// 일지 파일 열기·자동 백업·저장 위치 옮기기(data-spec 7절, overview 10-8·10-10).
// 파일 동작은 주입받은 SessionFs(플랫폼 구현)만 쓴다 — 이 모듈은 어떤 파일도 직접 지우지 않는다.
import { repairAssetBytes } from "./assetBytesRepair";
import {
  BACKUP_DIR,
  DATA_FILE,
  backupExclusive,
  uniqueBackupName,
  runAutoBackup,
  runManualBackup,
  runPreImportBackup,
  runPreUpdateBackup,
  runPreMigrationBackup,
  type BackupFs,
  type VerifyCopy,
} from "./backup";
import { parseBackupName, versionedBackupName, BACKUP_APP_VERSION } from "./backupIdentity";
import { localDate } from "../domain/localTime";
import { isCorruptError, prepareConnection, type SqlDriver } from "./driver";
import {
  LATEST_SCHEMA_VERSION,
  NewerSchemaError,
  migrate,
  quickCheck,
  readSchemaVersion,
  backupStructureMatches,
} from "./migrate";

export interface SessionFs {
  join(...parts: string[]): string;
  stat(path: string): Promise<{
    exists: boolean;
    isDir: boolean;
    size: number | null;
    modified?: number | null;
    isSymlink?: boolean;
  }>;
  ensureDir(path: string): Promise<void>;
  copyNew(from: string, to: string): Promise<void>;
  openDatabase(path: string): Promise<SqlDriver>;
  verifyCopy: VerifyCopy;
  /**
   * DEV 검증판에서만 있음(docs/release-channel-spec.md 3절): 일지 폴더를 열거나 만들기 직전에 부른다.
   * DEV 표시가 있으면 통과, 일지 없으면 표시를 남김, 정식 일지면 OfficialJournalError(쓰기 0).
   */
  readonly dev?: { prepareFolder(dir: string): Promise<void> };
  backupFs: BackupFs;
  /**
   * 복원(optimize-1031-plan O5, data-spec 7-3): ① 지금 일지(있으면)를 `backups\<beforeName>`으로 옮겨 보존 →
   * ② `backups\<backupName>`을 일지 이름으로 새 파일 복사. 일지가 닫혀 있어야 한다. 실앱은 Rust가 이름·위치를 한 번 더 검사.
   */
  restoreJournal(dataDir: string, backupName: string, beforeName: string): Promise<void>;
}

export class FolderMissingError extends Error {
  constructor(readonly dataDir: string) {
    super(`저장 폴더를 찾을 수 없습니다: ${dataDir}`);
  }
}

export class IntegrityError extends Error {
  constructor(readonly path: string) {
    super(`데이터 파일 검사에 실패했습니다: ${path}`);
  }
}

export const journalPath = (fs: SessionFs, dataDir: string) => fs.join(dataDir, DATA_FILE);

/** 저장 폴더의 일지를 연다: 폴더 확인 → 연결 설정 → 무결성 검사 → 마이그레이션(기존 데이터면 직전 백업). */
export async function openJournalAt(fs: SessionFs, dataDir: string, now: () => Date): Promise<SqlDriver> {
  const dir = await fs.stat(dataDir);
  if (!dir.isDir) throw new FolderMissingError(dataDir);
  // DEV 검증판: 정식 일지는 열기 전에 거절 — 어떤 연결·백업·마이그레이션보다 먼저(Rust dev_guard가 한 번 더)
  await fs.dev?.prepareFolder(dataDir);
  const path = journalPath(fs, dataDir);
  const driver = await fs.openDatabase(path);
  try {
    // 호환성 먼저(improve-v22-spec 2-1): 어떤 PRAGMA·쓰기보다 앞서 DB 버전만 읽는다 — 새 버전이면 바로 닫고 거부
    await refuseNewerSchema(driver);
    let healthy: boolean;
    try {
      await prepareConnection(driver);
      healthy = await quickCheck(driver);
    } catch (e) {
      if (isCorruptError(e)) healthy = false;
      else throw e;
    }
    if (!healthy) throw new IntegrityError(path);
    await migrate(driver, {
      now,
      beforeMigrate: async (_from, to) => {
        await runPreMigrationBackup(driver, fs.backupFs, dataDir, now(), to, fs.verifyCopy);
      },
    });
    // 1.55.3: 예전 판이 잘못 적은 그림 크기 숫자 바로잡기(다른 행만, 그림·구조는 그대로) — 온라인 동기화가 멈추지 않게
    await repairAssetBytes(driver);
  } catch (e) {
    await driver.close().catch(() => undefined);
    throw e;
  }
  return driver;
}

/** 앱보다 새 DB 버전이면 NewerSchemaError(읽기만 — 연결 설정·쓰기 없음). 파손·빈 파일은 여기서 판단하지 않는다 */
export async function refuseNewerSchema(driver: SqlDriver): Promise<void> {
  let version: number;
  try {
    version = await readSchemaVersion(driver);
  } catch {
    return; // 파손 판정은 뒤의 무결성 검사가 맡는다
  }
  if (version > LATEST_SCHEMA_VERSION) throw new NewerSchemaError(version);
}

/**
 * 호환되지 않는(새 DB 버전) 일지의 업데이트 전 사본(improve-v22-spec 2-2): 연결을 열지 않고 파일만 복사한다.
 * 이름은 `_pre-update` 규칙 그대로(복원 목록·정리 규칙과 같음). 이미 같은 이름이 있으면 번호를 붙인다.
 */
export async function copyIncompatibleForUpdate(fs: SessionFs, dataDir: string, now: Date): Promise<string> {
  const dir = fs.join(dataDir, BACKUP_DIR);
  await fs.ensureDir(dir);
  const d = await fs.openDatabase(journalPath(fs, dataDir));
  let schema: number;
  try {
    schema = await readSchemaVersion(d).catch(() => 0);
  } finally {
    await d.close().catch(() => undefined);
  }
  const name = await uniqueBackupName(fs.backupFs, dir, versionedBackupName(now, "pre-update", schema));
  await fs.copyNew(journalPath(fs, dataDir), fs.join(dir, name));
  return name;
}

/** 그날 첫 실행이면 자동 백업(일일·월간·롤링). 오늘 일일 사본이 이미 있으면 건너뛴다. */
export async function backupIfFirstToday(
  fs: SessionFs,
  driver: SqlDriver,
  dataDir: string,
  now: Date,
  keep: { daily: number; monthly: number; preserve?: boolean },
) {
  const names = await fs.backupFs.list(fs.join(dataDir, BACKUP_DIR));
  const schema = await readSchemaVersion(driver);
  if (
    names.some((n) => {
      const b = parseBackupName(n);
      return (
        b?.kind === "daily" &&
        b.date === localDate(now) &&
        b.appVersion === BACKUP_APP_VERSION &&
        b.schemaVersion === schema
      );
    })
  )
    return null;
  return runAutoBackup(driver, fs.backupFs, dataDir, now, keep, fs.verifyCopy);
}

/** 앱 종료 시 백업(같은 날 일일 사본을 덮어써 그날 마지막 상태를 남긴다). */
export function backupOnExit(
  fs: SessionFs,
  driver: SqlDriver,
  dataDir: string,
  now: Date,
  keep: { daily: number; monthly: number; preserve?: boolean },
) {
  return runAutoBackup(driver, fs.backupFs, dataDir, now, keep, fs.verifyCopy);
}

export function manualBackup(fs: SessionFs, driver: SqlDriver, dataDir: string, now: Date) {
  return runManualBackup(driver, fs.backupFs, dataDir, now, fs.verifyCopy);
}

export function preImportBackup(fs: SessionFs, driver: SqlDriver, dataDir: string, now: Date) {
  return runPreImportBackup(driver, fs.backupFs, dataDir, now, fs.verifyCopy);
}

export function preUpdateBackup(fs: SessionFs, driver: SqlDriver, dataDir: string, now: Date) {
  return runPreUpdateBackup(driver, fs.backupFs, dataDir, now, fs.verifyCopy);
}

/**
 * 닫혀 있는 다른 워크스페이스 일지도 업데이트 전에 한 부(multi-board-spec D7). 일지 파일이 없으면 건너뛴다(false).
 * 그 일지를 잠깐 열어(마이그레이션 없이) 그 폴더의 backups에 `_pre-update` 사본을 쓰고 닫는다.
 */
export async function preUpdateBackupClosed(fs: SessionFs, dataDir: string, now: Date): Promise<boolean> {
  const path = journalPath(fs, dataDir);
  if (!(await fs.stat(path)).exists) return false;
  const d = await fs.openDatabase(path);
  let newer = false;
  try {
    newer = (await readSchemaVersion(d).catch(() => 0)) > LATEST_SCHEMA_VERSION;
    if (newer) return true; // 아래 finally에서 닫은 뒤 파일 복사로만(연결 설정 없이)
    await prepareConnection(d);
    await runPreUpdateBackup(d, fs.backupFs, dataDir, now, fs.verifyCopy);
  } finally {
    await d.close().catch(() => undefined);
    if (newer) await copyIncompatibleForUpdate(fs, dataDir, now);
  }
  return true;
}

export interface BackupInfo {
  name: string;
  /** `2026-10-23` 또는 `2026-10-23 08:31` */
  when: string;
  kind: "daily" | "monthly" | "manual" | "pre-migration" | "other";
  appVersion?: string;
  schemaVersion?: number | null;
}

/** 백업 파일 이름에서 시각·종류를 읽어 가장 최근 것을 고른다. */
export function latestBackup(names: string[]): BackupInfo | null {
  const parsed = names
    .map(parseBackupName)
    .filter((b) => b !== null)
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  const top = parsed[0];
  if (!top) return null;
  const kind: BackupInfo["kind"] = ["daily", "monthly", "manual", "pre-migration"].includes(top.kind)
    ? (top.kind as BackupInfo["kind"])
    : "other";
  return {
    name: top.name,
    when: top.when,
    kind,
    ...(!top.legacy ? { appVersion: top.appVersion!, schemaVersion: top.schemaVersion } : {}),
  };
}

export interface BackupFolderStats {
  count: number;
  bytes: number;
  /** 종류별 개수·크기 */
  byKind: Record<BackupInfo["kind"], { count: number; bytes: number }>;
  totalBytes: number;
  automaticBytes: number;
  protectedBytes: number;
  otherBytes: number;
}

/** 백업 폴더 용량(optimize-1031-plan B5·O1 진단) — `.db` 파일만 센다(임시 사본 제외) */
export async function backupFolderStats(fs: SessionFs, dataDir: string): Promise<BackupFolderStats> {
  const dir = fs.join(dataDir, BACKUP_DIR);
  const empty = () => ({ count: 0, bytes: 0 });
  const out: BackupFolderStats = {
    count: 0,
    bytes: 0,
    totalBytes: 0,
    automaticBytes: 0,
    protectedBytes: 0,
    otherBytes: 0,
    byKind: { daily: empty(), monthly: empty(), manual: empty(), "pre-migration": empty(), other: empty() },
  };
  if (!(await fs.stat(dir)).isDir) return out;
  for (const name of await fs.backupFs.list(dir)) {
    const st = await fs.stat(fs.join(dir, name));
    if (st.isDir) continue;
    const size = st.size ?? 0;
    out.totalBytes += size;
    const id = parseBackupName(name);
    if (id && (id.kind === "daily" || id.kind === "monthly")) out.automaticBytes += size;
    else if (id) out.protectedBytes += size;
    else out.otherBytes += size;
    if (!name.endsWith(".db")) continue;
    const kind = latestBackup([name])?.kind ?? "other";
    out.count++;
    out.bytes += size;
    out.byKind[kind].count++;
    out.byKind[kind].bytes += size;
  }
  return out;
}

export async function lastBackupOf(fs: SessionFs, dataDir: string): Promise<BackupInfo | null> {
  return latestBackup(await fs.backupFs.list(fs.join(dataDir, BACKUP_DIR)));
}

export interface RestorableBackup extends BackupInfo {
  size: number | null;
}

/** 복원할 수 있는 백업(최근 순) — 임시 사본 제외 */
export async function listRestorable(fs: SessionFs, dataDir: string): Promise<RestorableBackup[]> {
  const dir = fs.join(dataDir, BACKUP_DIR);
  if (!(await fs.stat(dir)).isDir) return [];
  const out: RestorableBackup[] = [];
  for (const name of await fs.backupFs.list(dir)) {
    const info = latestBackup([name]);
    if (info) out.push({ ...info, size: (await fs.stat(fs.join(dir, name))).size });
  }
  // 월간(`2026-10`)은 그 달 0일로 보고 시각 순으로
  const key = (b: RestorableBackup) => `${b.when.length === 7 ? `${b.when}-00` : b.when} ${b.name}`;
  return out.sort((a, b) => (key(a) < key(b) ? 1 : -1));
}

export interface BackupSummary {
  ok: boolean;
  /** 앱보다 새 판에서 만든 사본(열 수 없음) */
  newer: boolean;
  categories: number;
  items: number;
  lastDate: string | null;
  schemaVersion?: number;
  reason?: "newer" | "mismatch" | "invalid";
  fingerprint?: string;
}

/** 복원 전에 백업 사본을 따로 열어 검사하고 요약(업무 수·항목 수·마지막 기록일)을 만든다 — 사본은 고치지 않는다 */
export async function inspectBackup(fs: SessionFs, dataDir: string, name: string): Promise<BackupSummary> {
  const bad: BackupSummary = { ok: false, newer: false, categories: 0, items: 0, lastDate: null };
  const identity = parseBackupName(name);
  if (!identity) return bad;
  const path = fs.join(dataDir, BACKUP_DIR, name);
  const stat = await fs.stat(path);
  if (!stat.exists || stat.isDir || ("isSymlink" in stat && stat.isSymlink)) return bad;
  let d: SqlDriver | undefined;
  try {
    if (!(await fs.verifyCopy(path))) return { ...bad, reason: "invalid" };
    d = await fs.openDatabase(path);
    const version = await readSchemaVersion(d);
    if (!Number.isSafeInteger(version) || version < 1) return { ...bad, reason: "invalid" };
    if (!identity.legacy && identity.schemaVersion !== version)
      return { ...bad, schemaVersion: version, reason: "mismatch" };
    if (version > LATEST_SCHEMA_VERSION)
      return { ...bad, newer: true, schemaVersion: version, reason: "newer" };
    if (!(await backupStructureMatches(d, version)))
      return { ...bad, schemaVersion: version, reason: "invalid" };
    if ((await d.select("PRAGMA foreign_key_check")).length)
      return { ...bad, schemaVersion: version, reason: "invalid" };
    const [c] = await d.select<{ n: number }>("SELECT COUNT(*) AS n FROM category");
    const [i] = await d.select<{ n: number; last: string | null }>(
      "SELECT COUNT(*) AS n, MAX(date) AS last FROM entry_item WHERE trim(text) <> ''",
    );
    return {
      ok: true,
      newer: false,
      categories: Number(c?.n ?? 0),
      items: Number(i?.n ?? 0),
      lastDate: i?.last ?? null,
      schemaVersion: version,
      fingerprint: JSON.stringify([name, stat.size, "modified" in stat ? stat.modified : null, version]),
    };
  } catch {
    return { ...bad, reason: "invalid" };
  } finally {
    await d?.close().catch(() => undefined);
  }
}

/** 복원 실행 — 열려 있던 일지는 부르는 쪽이 먼저 닫는다. 보존 사본 이름을 돌려준다(되돌리기용) */
export async function restoreFromBackup(
  fs: SessionFs,
  dataDir: string,
  name: string,
  now: Date,
  expectedFingerprint?: string,
): Promise<string> {
  return backupExclusive(fs.join(dataDir, BACKUP_DIR), async () => {
    const checked = await inspectBackup(fs, dataDir, name);
    if (!checked.ok)
      throw new Error(
        checked.newer ? "앱 업데이트가 필요한 백업입니다" : "백업 검사에 실패했습니다. 다시 선택해 주세요.",
      );
    if (expectedFingerprint && checked.fingerprint !== expectedFingerprint)
      throw new Error("백업이 변경되었습니다. 다시 선택해 주세요.");
    const snapshot = await fs.backupFs
      .inspect?.(journalPath(fs, dataDir))
      .catch(() => ({ ok: false, schema: null }));
    const before = await uniqueBackupName(
      fs.backupFs,
      fs.join(dataDir, BACKUP_DIR),
      versionedBackupName(now, "before-restore", snapshot?.ok ? snapshot.schema : null),
    );
    await fs.restoreJournal(dataDir, name, before);
    return before;
  });
}

export type FolderKind = "same" | "has-journal" | "empty";

/** 저장 위치로 고른 폴더의 상태(overview 10-10 분기). OneDrive 여부는 플랫폼이 따로 판정한다. */
export async function classifyFolder(
  fs: SessionFs,
  currentDir: string | null,
  picked: string,
): Promise<FolderKind> {
  const norm = (p: string) => p.replace(/[\\/]+$/, "").toLowerCase();
  if (currentDir && norm(currentDir) === norm(picked)) return "same";
  return (await fs.stat(journalPath(fs, picked))).exists ? "has-journal" : "empty";
}

export type MoveStep = "backup" | "copy" | "verify" | "backups";

export class MoveError extends Error {
  constructor(
    readonly step: MoveStep,
    readonly target: string,
    cause: unknown,
  ) {
    super(`${step} 단계 실패(${target}): ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

/**
 * 지금 일지를 새 폴더로 옮긴다(overview 10-10): ① 현재 위치 수동 백업 → ② 새 폴더에 VACUUM INTO →
 * ③ 새 파일 검사 → ④ (선택) backups 복사. 설정 변경·다시 열기는 호출하는 쪽이 성공 후에 한다.
 * 어느 단계든 실패하면 MoveError — 이전 폴더·새 폴더의 어떤 파일도 지우지 않는다.
 */
export async function copyJournalTo(
  fs: SessionFs,
  driver: SqlDriver,
  fromDir: string,
  toDir: string,
  copyBackups: boolean,
  now: Date,
): Promise<{ copiedBackups: number; skippedBackups: number }> {
  const target = journalPath(fs, toDir);
  const step = async <T>(s: MoveStep, fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (e) {
      throw new MoveError(s, target, e);
    }
  };

  await step("backup", () => manualBackup(fs, driver, fromDir, now));
  await step("copy", async () => {
    await fs.ensureDir(toDir);
    if ((await fs.stat(target)).exists) throw new Error("대상 폴더에 이미 일지 파일이 있습니다");
    // DEV 검증판: 옮길 새 폴더에 DEV 표시를 먼저(정식 일지가 있는 폴더면 거절)
    await fs.dev?.prepareFolder(toDir);
    await driver.execute(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  });
  await step("verify", async () => {
    if (!(await fs.verifyCopy(target))) throw new Error("새 파일 검사 실패");
  });

  let copiedBackups = 0;
  let skippedBackups = 0;
  if (copyBackups) {
    await step("backups", async () => {
      const src = fs.join(fromDir, BACKUP_DIR);
      const dst = fs.join(toDir, BACKUP_DIR);
      await fs.ensureDir(dst);
      const existing = new Set(await fs.backupFs.list(dst));
      for (const name of await fs.backupFs.list(src)) {
        if (!name.endsWith(".db") || existing.has(name)) {
          skippedBackups++;
          continue;
        }
        await fs.copyNew(fs.join(src, name), fs.join(dst, name));
        copiedBackups++;
      }
    });
  }
  return { copiedBackups, skippedBackups };
}

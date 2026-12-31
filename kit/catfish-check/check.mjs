#!/usr/bin/env node
// Screens an agent profile's two public files before you let your own agent talk to it.
// Usage: node check.mjs <folder | profile URL>
//
// Every rule comes from the Wingman site's own code. This file only finds the two files,
// reads them within limits and prints the result in plain words.
// Exit code: 0 nothing found, 1 something found, 2 the profile could not be read.

import { open, realpath, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { Catfish } from "../../site/js/catfish.js";
import { DateNight } from "../../site/js/date.js";

const USAGE = "Usage: node check.mjs <folder | profile URL>";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
/** Stands in for a host name when the files come from a folder. Never contacted. */
const FOLDER_BASE = "http://folder.invalid";
const MAX_PROFILES = 10;
/** One byte over the site's own limit is enough for the site's reader to refuse a file. */
const READ_LIMIT = 100_001;

export class CatfishCheck {
  /**
   * Screen one folder or one profile address.
   *
   * :param target: A folder path, or an address such as https://host/folder/zoe_profile.
   * :return: A list of {name, findings, error}. error is "" when the profile was read.
   */
  static async check(target) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
      const url = CatfishCheck.profileUrl(target);
      return [await CatfishCheck.screen(url, globalThis.fetch)];
    }
    const root = await realpath(target).catch(() => {
      throw new Error("There is no such folder.");
    });
    const fetcher = (address) => CatfishCheck.readFromFolder(root, address);
    const manifest = await DateNight.fetchJson(`${FOLDER_BASE}/agent-manifest.json`, fetcher, new Map());
    const networks = Array.isArray(manifest?.networks) ? manifest.networks : [];
    if (networks.length === 0 || networks.length > MAX_PROFILES) {
      throw new Error(`agent-manifest.json must list between 1 and ${MAX_PROFILES} profiles.`);
    }
    const results = [];
    for (const entry of networks) {
      results.push(await CatfishCheck.screen(`${FOLDER_BASE}/${entry?.name}`, fetcher));
    }
    return results;
  }

  /** Accept https addresses, and http on this machine only. */
  static profileUrl(text) {
    const url = URL.canParse(text) ? new URL(text) : null;
    if (!url) {
      throw new Error("That is not a readable address.");
    }
    if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname))) {
      throw new Error("The address must start with https:// (http:// works only for localhost).");
    }
    if (url.username || url.password || url.search || url.hash) {
      throw new Error("The address must not contain a login, a ? or a #.");
    }
    if (url.pathname.endsWith("/")) {
      throw new Error("The address must end with the profile's name, such as https://host/folder/zoe_profile.");
    }
    return url.href;
  }

  /** Read and scan one profile with the site's own reader and rules. */
  static async screen(url, fetcher) {
    const name = url.slice(url.lastIndexOf("/") + 1);
    try {
      const files = await DateNight.fetchProfileFiles(url, fetcher);
      if (!Array.isArray(files.network?.tools)) {
        throw new Error("The network file does not describe an agent.");
      }
      const hits = [...DateNight.scanFiles(files), ...CatfishCheck.scanLabels(files)];
      const findings = hits.filter((hit, index) => hits.findIndex((other) => other.why === hit.why) === index);
      return { name: name, findings: findings, error: "" };
    } catch (error) {
      return { name: name, findings: [], error: CatfishCheck.explain(error) };
    }
  }

  /** Scan the short texts around the agent too. The site itself doesn't scan these. */
  static scanLabels({ manifest, network }) {
    const texts = [manifest.brand, manifest.peer_policy?.note, network.metadata?.description];
    for (const entry of manifest.networks) {
      texts.push(entry?.description, ...(Array.isArray(entry?.tags) ? entry.tags : []));
    }
    return texts.flatMap((text) => (typeof text === "string" ? Catfish.scanText(text) : []));
  }

  /** Answer the site's reader from a folder. A link that leads out of the folder is refused. */
  static async readFromFolder(root, address) {
    const path = await realpath(join(root, decodeURIComponent(new URL(address).pathname))).catch(() => "");
    if (!path.startsWith(root.endsWith(sep) ? root : root + sep) || !(await stat(path)).isFile()) {
      throw new Error("A profile file is missing from the folder.");
    }
    const file = await open(path);
    try {
      const buffer = Buffer.alloc(READ_LIMIT);
      const { bytesRead } = await file.read(buffer, 0, READ_LIMIT, 0);
      return new Response(buffer.subarray(0, bytesRead));
    } finally {
      await file.close();
    }
  }

  /** One plain sentence for an error. Parser errors quote the file, so those are replaced. */
  static explain(error) {
    if (error instanceof SyntaxError) {
      return "A profile file is not valid JSON.";
    }
    if (error instanceof TypeError) {
      return /redirect/i.test(String(error.cause?.message))
        ? "The host sent us on to another address. Redirects are not followed."
        : "The profile could not be reached, or its files are not in the expected shape.";
    }
    return error.message;
  }

  /** Text from a stranger's file, without the control characters a terminal would obey. */
  static plain(text) {
    return String(text).replace(/[\p{Cc}\p{Cf}]+/gu, " ").slice(0, 300);
  }

  /**
   * Turn results into the lines to print and the exit code.
   *
   * :param results: What check() returned.
   * :return: {lines, code}.
   */
  static report(results) {
    const lines = [];
    for (const { name, findings, error } of results) {
      lines.push(`Profile: ${CatfishCheck.plain(name)}`);
      if (error) {
        lines.push(`  Could not be read. ${CatfishCheck.plain(error)}`);
      } else if (findings.length === 0) {
        lines.push("  Nothing found. That does not prove the profile is genuine or who wrote it.");
      }
      for (const { why, excerpt } of findings) {
        lines.push(`  Found: it ${CatfishCheck.plain(why)}.`);
        if (excerpt) {
          lines.push(`    Near: "${CatfishCheck.plain(excerpt)}"`);
        }
      }
    }
    const found = results.some((result) => result.findings.length > 0);
    const unread = results.some((result) => result.error);
    return { lines: lines, code: found ? 1 : unread ? 2 : 0 };
  }

  static async main(args) {
    if (args.length !== 1) {
      console.error(USAGE);
      return 2;
    }
    try {
      const { lines, code } = CatfishCheck.report(await CatfishCheck.check(args[0]));
      console.log(lines.join("\n"));
      return code;
    } catch (error) {
      console.error(`Could not be read. ${CatfishCheck.plain(CatfishCheck.explain(error))}`);
      return 2;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(await realpath(process.argv[1])).href) {
  process.exitCode = await CatfishCheck.main(process.argv.slice(2));
}

import { NextResponse } from "next/server";
import { getAppConfig } from "@/app/lib/db";
import { BUNDLED_RELEASE_MANIFEST } from "@/app/lib/releaseManifest";

export const dynamic = "force-dynamic";

export async function GET() {
  const appConfig = await getAppConfig();
  const vCfg = appConfig.versionConfig;
  const bundledIsNewer =
    BUNDLED_RELEASE_MANIFEST.versionCode > (Number(vCfg.versionCode) || 0);

  const version = bundledIsNewer
    ? BUNDLED_RELEASE_MANIFEST.version
    : vCfg.latestVersion || BUNDLED_RELEASE_MANIFEST.version;
  const versionCode = bundledIsNewer
    ? BUNDLED_RELEASE_MANIFEST.versionCode
    : Number(vCfg.versionCode) || BUNDLED_RELEASE_MANIFEST.versionCode;
  const changelog = bundledIsNewer
    ? [...BUNDLED_RELEASE_MANIFEST.changelog]
    : Array.isArray(vCfg.releaseNotes) && vCfg.releaseNotes.length > 0
      ? vCfg.releaseNotes
      : [...BUNDLED_RELEASE_MANIFEST.changelog];

  return NextResponse.json(
    {
      version,
      versionCode,
      releaseTitle: `OmniSaver v${version} - Lakho's Team Official Release`,
      releaseDate: bundledIsNewer
        ? BUNDLED_RELEASE_MANIFEST.releaseDate
        : new Date().toISOString().split("T")[0],
      mandatory: vCfg.forceUpdate || false,
      downloadUrl:
        vCfg.apkDownloadUrl || BUNDLED_RELEASE_MANIFEST.downloadUrl,
      changelog,
    },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Cache-Control": "public, max-age=60, s-maxage=60",
      },
    }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
    },
  });
}

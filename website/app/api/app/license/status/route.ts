import { NextRequest, NextResponse } from "next/server";
import { getDeviceLicenseStatus, getDeviceNotifications } from "@/app/lib/db";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const deviceId = (searchParams.get("deviceId") || "").trim();

    if (!deviceId) {
      return NextResponse.json(
        { error: "deviceId query parameter is required" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const [licenseStatus, notifications] = await Promise.all([
      getDeviceLicenseStatus(deviceId),
      getDeviceNotifications(deviceId),
    ]);

    return NextResponse.json(
      {
        success: true,
        ...licenseStatus,
        notifications,
        syncedAt: Date.now(),
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to check license status";
    return NextResponse.json({ error: message }, { status: 500, headers: CORS_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { deviceId?: string };
    const deviceId = (body?.deviceId || "").trim();

    if (!deviceId) {
      return NextResponse.json(
        { error: "deviceId is required" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const [licenseStatus, notifications] = await Promise.all([
      getDeviceLicenseStatus(deviceId),
      getDeviceNotifications(deviceId),
    ]);

    return NextResponse.json(
      {
        success: true,
        ...licenseStatus,
        notifications,
        syncedAt: Date.now(),
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to check license status";
    return NextResponse.json({ error: message }, { status: 500, headers: CORS_HEADERS });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/app/lib/adminAuth";
import {
  listLicenses,
  createLicense,
  extendLicense,
  revokeLicense,
  approveLicense,
  recordDeviceNotification,
  sendExpoPushToDevice,
} from "@/app/lib/db";

export const dynamic = "force-dynamic";

function formatExpiryReadable(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "soon";
  }
}

async function notifyDeviceOfLicenseChange(params: {
  deviceId: string;
  action: string;
  title: string;
  body: string;
  planType?: string;
  expiresAt?: number;
}) {
  if (!params.deviceId) return;
  await Promise.allSettled([
    recordDeviceNotification({
      deviceId: params.deviceId,
      title: params.title,
      body: params.body,
      category: "system",
      action: params.action,
      planType: params.planType,
      expiresAt: params.expiresAt,
    }),
    sendExpoPushToDevice(params.deviceId, params.title, params.body, {
      action: params.action,
      planType: params.planType,
      expiresAt: params.expiresAt,
    }),
  ]);
}

export async function GET(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const licenses = await listLicenses();
  return NextResponse.json({ success: true, licenses });
}

export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const body: any = await req.json();
    const { action } = body;

    if (action === "create") {
      const { deviceId, planType, pricePkr, notes, tid } = body;
      if (!deviceId || !planType) {
        return NextResponse.json({ error: "Device ID and Plan Type are required" }, { status: 400 });
      }

      const license = await createLicense({
        deviceId,
        planType,
        pricePkr,
        notes,
        tid,
      });

      await notifyDeviceOfLicenseChange({
        deviceId: license.deviceId,
        action: "license_created",
        title: "⚡ VIP PRO Activated!",
        body: `Your ${license.planType.toUpperCase()} VIP pass is now active until ${formatExpiryReadable(license.expiresAt)}.`,
        planType: license.planType,
        expiresAt: license.expiresAt,
      });

      const allLicenses = await listLicenses();
      return NextResponse.json({ success: true, license, licenses: allLicenses });
    }

    if (action === "extend") {
      const { key, days = 30 } = body;
      if (!key) return NextResponse.json({ error: "License key is required" }, { status: 400 });

      const addedDays = Number(days) || 30;
      const updated = await extendLicense(key, addedDays);
      if (!updated) return NextResponse.json({ error: "License not found" }, { status: 404 });

      await notifyDeviceOfLicenseChange({
        deviceId: updated.deviceId,
        action: "license_extended",
        title: `🎉 VIP PRO Extended +${addedDays} Days!`,
        body: `Your VIP access has been extended by ${addedDays} days. New expiry: ${formatExpiryReadable(updated.expiresAt)}.`,
        planType: updated.planType,
        expiresAt: updated.expiresAt,
      });

      const allLicenses = await listLicenses();
      return NextResponse.json({ success: true, license: updated, licenses: allLicenses });
    }

    if (action === "approve") {
      const { key } = body;
      if (!key) return NextResponse.json({ error: "License key is required" }, { status: 400 });

      const updated = await approveLicense(key);
      if (!updated) return NextResponse.json({ error: "License not found" }, { status: 404 });

      await notifyDeviceOfLicenseChange({
        deviceId: updated.deviceId,
        action: "license_approved",
        title: "✅ Payment Approved — VIP PRO Active!",
        body: `Your payment was verified! Full ${updated.planType.toUpperCase()} VIP pass is active until ${formatExpiryReadable(updated.expiresAt)}.`,
        planType: updated.planType,
        expiresAt: updated.expiresAt,
      });

      const allLicenses = await listLicenses();
      return NextResponse.json({ success: true, license: updated, licenses: allLicenses });
    }

    if (action === "reject") {
      const { key } = body;
      if (!key) return NextResponse.json({ error: "License key is required" }, { status: 400 });

      const updated = await revokeLicense(key);
      if (!updated) return NextResponse.json({ error: "License not found" }, { status: 404 });

      await notifyDeviceOfLicenseChange({
        deviceId: updated.deviceId,
        action: "license_rejected",
        title: "❌ Payment Verification Failed",
        body: `Your submitted TID could not be verified. Please contact support or submit a valid receipt.`,
        planType: "free",
        expiresAt: updated.expiresAt,
      });

      const allLicenses = await listLicenses();
      return NextResponse.json({ success: true, license: updated, licenses: allLicenses });
    }

    if (action === "revoke") {
      const { key } = body;
      if (!key) return NextResponse.json({ error: "License key is required" }, { status: 400 });

      const updated = await revokeLicense(key);
      if (!updated) return NextResponse.json({ error: "License not found" }, { status: 404 });

      await notifyDeviceOfLicenseChange({
        deviceId: updated.deviceId,
        action: "license_revoked",
        title: "⚠️ VIP PRO License Revoked",
        body: `Your PRO license has been deactivated by the administrator.`,
        planType: "free",
        expiresAt: updated.expiresAt,
      });

      const allLicenses = await listLicenses();
      return NextResponse.json({ success: true, license: updated, licenses: allLicenses });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "License operation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

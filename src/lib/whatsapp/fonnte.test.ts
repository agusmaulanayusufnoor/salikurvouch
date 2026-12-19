import { describe, expect, it } from "vitest";
import {
  buildRejectedWhatsappMessage,
  buildVoucherWhatsappMessage,
  normalizeWhatsappNumber,
} from "./fonnte";

describe("fonnte whatsapp helper", () => {
  it("normalizes Indonesian WhatsApp numbers", () => {
    expect(normalizeWhatsappNumber("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeWhatsappNumber("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizeWhatsappNumber("81234567890")).toBe("6281234567890");
    expect(normalizeWhatsappNumber("628571234567")).toBe("628571234567");
    expect(normalizeWhatsappNumber("0211234567")).toBeNull();
    expect(normalizeWhatsappNumber("12345")).toBeNull();
    expect(normalizeWhatsappNumber("")).toBeNull();
  });

  it("formats voucher message cleanly with lowercase code and login link", () => {
    const msg = buildVoucherWhatsappMessage({
      serverName: "SalikurNet",
      orderCode: "SVQ-20261219-ABC123",
      profile: "50000",
      uptimeLabel: "30 Hari",
      amount: 50000,
      voucherCode: "ab12c",
      dnsName: "wifi.salikur.net",
    });

    expect(msg).toContain("SVQ-20261219-ABC123");
    expect(msg).toContain("ab12c");
    expect(msg).toContain("50.000");
    expect(msg).toContain("http://wifi.salikur.net/login?username=ab12c&password=ab12c");
  });

  it("formats rejection message with order id and reason", () => {
    const msg = buildRejectedWhatsappMessage({
      serverName: "SalikurNet",
      orderCode: "SVQ-20261219-97698F",
      profile: "50000",
      amount: 50000,
      reason: "Bukti pembayaran tidak valid",
    });

    expect(msg).toContain("SVQ-20261219-97698F");
    expect(msg).toContain("Bukti pembayaran tidak valid");
    expect(msg).toContain("50.000");
  });
});

"use client";

import { useState } from "react";
import { VoucherPrintToolbar } from "./voucher-print-toolbar";

export const VOUCHERS_PER_A4_PAGE = 50; // 5 columns x 10 rows per A4 portrait page

export interface PrintableVoucherCard {
  num: number;
  username: string;
  password: string;
  loginType: string;
  profile: string;
  price: number;
  uptimeLabel: string;
  quotaLabel: string;
  dns: string;
  badgeColor: string;
  qrDataUrl?: string;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

export function VoucherA4PrintSheet({
  title,
  subtitle,
  cards,
  backHref,
  backLabel,
  emptyMessage = "Tidak ada kode voucher untuk dicetak.",
}: {
  title: string;
  subtitle?: string;
  cards: PrintableVoucherCard[];
  backHref: string;
  backLabel: string;
  emptyMessage?: string;
}) {
  const [showQr, setShowQr] = useState(true);
  const pages = chunkArray(cards, VOUCHERS_PER_A4_PAGE);

  return (
    <div className="min-h-screen bg-slate-100 pb-10 text-slate-900 print:min-h-0 print:bg-white print:pb-0">
      <style>{`
        @page {
          size: A4 portrait;
          margin: 5mm;
        }
        @media print {
          html,
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .voucher-a4-page {
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            break-inside: avoid;
          }
          .voucher-a4-page-break {
            break-after: page;
            page-break-after: always;
          }
        }
        .voucher-a4-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          grid-auto-rows: 26.5mm;
          gap: 1.8mm;
        }
      `}</style>

      <VoucherPrintToolbar
        title={title}
        subtitle={subtitle}
        count={cards.length}
        pageCount={pages.length}
        backHref={backHref}
        backLabel={backLabel}
        showQr={showQr}
        onToggleQr={setShowQr}
      />

      {cards.length === 0 ? (
        <div className="mx-auto max-w-[210mm] bg-white p-6 shadow-sm print:max-w-none print:shadow-none">
          <p className="py-12 text-center text-sm text-slate-500">
            {emptyMessage}
          </p>
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0">
          {pages.map((pageCards, pageIdx) => {
            const isLastPage = pageIdx === pages.length - 1;
            return (
              <section
                key={`page-${pageIdx + 1}`}
                className={`voucher-a4-page mx-auto w-[210mm] max-w-full bg-white p-[5mm] shadow-sm ${
                  !isLastPage ? "voucher-a4-page-break" : ""
                }`}
              >
                <div className="voucher-a4-grid">
                  {pageCards.map((card) => {
                    const isCodeOnly =
                      card.loginType === "vc" ||
                      card.username === card.password;
                    const codeFontSize =
                      card.username.length > 8 ? "13px" : "16px";

                    return (
                      <div
                        key={`${card.num}-${card.username}`}
                        className="relative h-full overflow-hidden break-inside-avoid bg-white"
                        style={{ border: "1px solid #FFE6C7" }}
                      >
                        {/* Diagonal Colored Wedge Background */}
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 160 115"
                          preserveAspectRatio="none"
                          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
                        >
                          <polygon
                            points="96,0 160,0 160,115 48,115"
                            fill={card.badgeColor}
                          />
                        </svg>

                        {/* PRICE (Top-Left Curved Badge) */}
                        <div
                          className="relative z-10 inline-flex items-baseline font-bold text-white"
                          style={{
                            marginTop: "3px",
                            backgroundColor: card.badgeColor,
                            borderRadius: "0 0 40px 0",
                            padding: "2px 16px 2px 15px",
                            fontFamily:
                              "'Arial Narrow', 'Roboto Condensed', ui-sans-serif, sans-serif",
                          }}
                        >
                          <span
                            style={{
                              position: "absolute",
                              left: "3px",
                              top: "2px",
                              fontSize: "8.5px",
                              fontWeight: 700,
                            }}
                          >
                            Rp.
                          </span>
                          <span
                            style={{
                              fontSize: "19px",
                              lineHeight: 1.05,
                              letterSpacing: "-0.02em",
                            }}
                          >
                            {card.price > 0
                              ? card.price.toLocaleString("id-ID")
                              : card.profile || "0"}
                          </span>
                        </div>

                        {/* NUM */}
                        <div
                          className="absolute z-10"
                          style={{
                            top: "30px",
                            left: "4px",
                            color: "#333333",
                            fontSize: "8.5px",
                            fontWeight: 600,
                            lineHeight: 1,
                          }}
                        >
                          [{card.num}]
                        </div>

                        {/* AKTIF & LIMIT (Top-Right) */}
                        <div
                          className="absolute z-10 text-right text-white"
                          style={{
                            top: "4px",
                            right: "3px",
                            lineHeight: 1.15,
                          }}
                        >
                          <div style={{ fontSize: "7.5px", fontWeight: 700 }}>
                            Aktif {card.uptimeLabel}
                          </div>
                          <div style={{ fontSize: "8px", fontWeight: 700 }}>
                            Data {card.quotaLabel}
                          </div>
                        </div>

                        {/* AKUN (Middle-Right) */}
                        <div
                          className="absolute z-10 text-right text-white"
                          style={{
                            top: "31px",
                            right: "0px",
                            maxWidth: "58%",
                          }}
                        >
                          {isCodeOnly ? (
                            <>
                              <div
                                className="inline-block font-bold text-white"
                                style={{
                                  backgroundColor: "#333333",
                                  fontFamily: "'Courier New', monospace",
                                  fontSize: "8px",
                                  padding: "1px 6px",
                                  marginBottom: "2px",
                                }}
                              >
                                VOUCHER
                              </div>
                              <div
                                className="truncate font-bold text-white"
                                style={{
                                  padding: "1px 4px 1px 6px",
                                  borderTop: "1px solid #ffffff",
                                  borderBottom: "1px solid #ffffff",
                                  fontSize: codeFontSize,
                                  lineHeight: 1.15,
                                  fontFamily:
                                    "'Trebuchet MS', ui-sans-serif, sans-serif",
                                }}
                              >
                                {card.username}
                              </div>
                            </>
                          ) : (
                            <>
                              <div
                                className="inline-block font-bold text-white"
                                style={{
                                  backgroundColor: "#333333",
                                  fontFamily: "'Courier New', monospace",
                                  fontSize: "8px",
                                  padding: "1px 6px",
                                  marginBottom: "2px",
                                }}
                              >
                                MEMBER
                              </div>
                              <div
                                className="truncate font-bold text-white"
                                style={{
                                  padding: "0px 4px 0px 6px",
                                  borderTop: "1px solid #ffffff",
                                  borderBottom: "1px solid #ffffff",
                                  fontSize: "10.5px",
                                  lineHeight: 1.25,
                                  fontFamily: "'Courier New', monospace",
                                }}
                              >
                                <span style={{ fontSize: "8px" }}>Us: </span>
                                {card.username}
                              </div>
                              <div
                                className="truncate font-bold text-white"
                                style={{
                                  padding: "0px 4px 0px 6px",
                                  borderBottom: "1px solid #ffffff",
                                  fontSize: "10.5px",
                                  lineHeight: 1.25,
                                  fontFamily: "'Courier New', monospace",
                                }}
                              >
                                <span style={{ fontSize: "8px" }}>Ps: </span>
                                {card.password}
                              </div>
                            </>
                          )}
                        </div>

                        {/* QRCODE (Bottom-Left) */}
                        {showQr && card.qrDataUrl ? (
                          <div
                            className="absolute z-10"
                            style={{
                              bottom: "11px",
                              left: "4px",
                              width: "42px",
                              height: "42px",
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={card.qrDataUrl}
                              alt={`QR ${card.username}`}
                              width={42}
                              height={42}
                              className="h-[42px] w-[42px] bg-white p-[1px]"
                            />
                          </div>
                        ) : null}

                        {/* LOGIN (Bottom-Right) */}
                        <div
                          className="absolute z-10 truncate text-right font-bold text-white"
                          style={{
                            bottom: "2px",
                            right: "4px",
                            fontSize: "7.5px",
                            maxWidth: "66%",
                          }}
                        >
                          Login : {card.dns}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

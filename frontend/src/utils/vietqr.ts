/**
 * Standards-compliant EMVCo / NAPAS 247 VietQR payload builder (100% client-side, zero external calls).
 * Generates dynamic QR strings pre-filled with destination bank BIN, account number,
 * exact VND amount, and unique transfer memo (order_code).
 */

export interface VietQrBankInfo {
  bin: string;
  shortName: string;
  fullName: string;
}

const BANK_DIRECTORY: Record<string, VietQrBankInfo> = {
  BIDV: { bin: '970418', shortName: 'BIDV', fullName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  VCB: { bin: '970436', shortName: 'Vietcombank', fullName: 'Ngân hàng TMCP Ngoại thương Việt Nam' },
  VIETCOMBANK: { bin: '970436', shortName: 'Vietcombank', fullName: 'Ngân hàng TMCP Ngoại thương Việt Nam' },
  ICB: { bin: '970415', shortName: 'VietinBank', fullName: 'Ngân hàng TMCP Công thương Việt Nam' },
  CTG: { bin: '970415', shortName: 'VietinBank', fullName: 'Ngân hàng TMCP Công thương Việt Nam' },
  VIETINBANK: { bin: '970415', shortName: 'VietinBank', fullName: 'Ngân hàng TMCP Công thương Việt Nam' },
  MB: { bin: '970422', shortName: 'MB Bank', fullName: 'Ngân hàng TMCP Quân đội' },
  MBBANK: { bin: '970422', shortName: 'MB Bank', fullName: 'Ngân hàng TMCP Quân đội' },
  TCB: { bin: '970407', shortName: 'Techcombank', fullName: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  TECHCOMBANK: { bin: '970407', shortName: 'Techcombank', fullName: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  ACB: { bin: '970416', shortName: 'ACB', fullName: 'Ngân hàng TMCP Á Châu' },
  VPB: { bin: '970432', shortName: 'VPBank', fullName: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  VPBANK: { bin: '970432', shortName: 'VPBank', fullName: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  TPB: { bin: '970423', shortName: 'TPBank', fullName: 'Ngân hàng TMCP Tiên Phong' },
  TPBANK: { bin: '970423', shortName: 'TPBank', fullName: 'Ngân hàng TMCP Tiên Phong' },
  STB: { bin: '970403', shortName: 'Sacombank', fullName: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
  SACOMBANK: { bin: '970403', shortName: 'Sacombank', fullName: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
  VBA: { bin: '970405', shortName: 'Agribank', fullName: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn' },
  AGRI: { bin: '970405', shortName: 'Agribank', fullName: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn' },
  AGRIBANK: { bin: '970405', shortName: 'Agribank', fullName: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn' },
  HDB: { bin: '970437', shortName: 'HDBank', fullName: 'Ngân hàng TMCP Phát triển TP.HCM' },
  HDBANK: { bin: '970437', shortName: 'HDBank', fullName: 'Ngân hàng TMCP Phát triển TP.HCM' },
  VIB: { bin: '970441', shortName: 'VIB', fullName: 'Ngân hàng TMCP Quốc tế Việt Nam' },
  SHB: { bin: '970443', shortName: 'SHB', fullName: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
  MSB: { bin: '970426', shortName: 'MSB', fullName: 'Ngân hàng TMCP Hàng Hải Việt Nam' },
  OCB: { bin: '970448', shortName: 'OCB', fullName: 'Ngân hàng TMCP Phương Đông' },
  LPB: { bin: '970449', shortName: 'LPBank', fullName: 'Ngân hàng TMCP Lộc Phát Việt Nam' },
  LPBANK: { bin: '970449', shortName: 'LPBank', fullName: 'Ngân hàng TMCP Lộc Phát Việt Nam' },
  SEAB: { bin: '970440', shortName: 'SeABank', fullName: 'Ngân hàng TMCP Đông Nam Á' },
  SEABANK: { bin: '970440', shortName: 'SeABank', fullName: 'Ngân hàng TMCP Đông Nam Á' },
  EIB: { bin: '970431', shortName: 'Eximbank', fullName: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam' },
  EXIMBANK: { bin: '970431', shortName: 'Eximbank', fullName: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam' },
  SCB: { bin: '970429', shortName: 'SCB', fullName: 'Ngân hàng TMCP Sài Gòn' },
  NAB: { bin: '970428', shortName: 'Nam A Bank', fullName: 'Ngân hàng TMCP Nam Á' },
  ABB: { bin: '970425', shortName: 'ABBank', fullName: 'Ngân hàng TMCP An Bình' },
  BAB: { bin: '970409', shortName: 'Bac A Bank', fullName: 'Ngân hàng TMCP Bắc Á' },
  BVB: { bin: '970454', shortName: 'BVBank', fullName: 'Ngân hàng TMCP Bản Việt' },
  TIMO: { bin: '970454', shortName: 'Timo (BVBank)', fullName: 'Ngân hàng số Timo by BVBank' },
  CAKE: { bin: '546034', shortName: 'CAKE by VPBank', fullName: 'Ngân hàng số CAKE by VPBank' },
  UBANK: { bin: '546035', shortName: 'Ubank by VPBank', fullName: 'Ngân hàng số Ubank by VPBank' },
  SHBVN: { bin: '970424', shortName: 'Shinhan Bank', fullName: 'Ngân hàng TNHH MTV Shinhan Việt Nam' },
  WVN: { bin: '970457', shortName: 'Woori Bank', fullName: 'Ngân hàng TNHH MTV Woori Việt Nam' },
  HSBC: { bin: '458761', shortName: 'HSBC', fullName: 'Ngân hàng TNHH MTV HSBC Việt Nam' },
};

const BIN_LOOKUP: Record<string, VietQrBankInfo> = Object.values(BANK_DIRECTORY).reduce(
  (acc, item) => {
    if (!acc[item.bin]) acc[item.bin] = item;
    return acc;
  },
  {} as Record<string, VietQrBankInfo>,
);

export function resolveVietQrBank(bankId: string): VietQrBankInfo | null {
  const key = (bankId || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!key) return null;
  if (BANK_DIRECTORY[key]) return BANK_DIRECTORY[key];
  if (/^\d{6}$/.test(key)) {
    return BIN_LOOKUP[key] ?? { bin: key, shortName: `BIN ${key}`, fullName: `Ngân hàng (BIN ${key})` };
  }
  return null;
}

function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

/** Standard EMVCo CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF). */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= (input.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function sanitizeAsciiMemo(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 \-_.]/g, '')
    .trim()
    .slice(0, 50);
}

export interface VietQrBuildResult {
  payload: string;
  bank: VietQrBankInfo;
}

export function buildVietQrPayload(params: {
  bankId: string;
  accountNo: string;
  amountVnd?: number;
  memo?: string;
}): VietQrBuildResult | null {
  const bank = resolveVietQrBank(params.bankId);
  const accountNo = (params.accountNo || '').trim().replace(/\s+/g, '');
  if (!bank || !/^[A-Za-z0-9]{4,32}$/.test(accountNo)) {
    return null;
  }

  const amount =
    typeof params.amountVnd === 'number' && Number.isFinite(params.amountVnd) && params.amountVnd > 0
      ? String(Math.round(params.amountVnd))
      : '';
  const memo = sanitizeAsciiMemo(params.memo ?? '');

  // Tag 38: NAPAS 247 Inter-Bank Fund Transfer to Account (QRIBFTTA)
  const beneficiary = tlv('00', bank.bin) + tlv('01', accountNo);
  const merchantAccount = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

  let body =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', amount ? '12' : '11') + // 12 = Dynamic QR, 11 = Static QR
    tlv('38', merchantAccount) +
    tlv('53', '704'); // VND (ISO 4217)

  if (amount) {
    body += tlv('54', amount);
  }

  body += tlv('58', 'VN');

  if (memo) {
    body += tlv('62', tlv('08', memo));
  }

  const withCrcTag = `${body}6304`;
  return {
    payload: withCrcTag + crc16CcittFalse(withCrcTag),
    bank,
  };
}

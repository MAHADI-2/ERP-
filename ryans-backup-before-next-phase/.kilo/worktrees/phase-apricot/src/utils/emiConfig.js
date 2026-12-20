// Edit to match real bank offers. rate = yearly flat interest %, 0 = zero-interest offer
const banks = [
  { bank: "City Bank", months: [3, 6, 9, 12], rate: 0, minAmount: 10000, processingFee: 0 },
  { bank: "BRAC Bank", months: [3, 6, 12], rate: 0, minAmount: 10000, processingFee: 0 },
  { bank: "EBL", months: [6, 12, 18, 24], rate: 9, minAmount: 10000, processingFee: 1 },
  { bank: "Dutch-Bangla Bank", months: [6, 12, 24], rate: 10, minAmount: 10000, processingFee: 1 },
  { bank: "Prime Bank", months: [3, 6, 12, 24, 36], rate: 11, minAmount: 15000, processingFee: 1.5 },
];

export default banks;

const TAX_RATES = new Set([0, 5, 12, 18, 28]);

const paise = (value) => Math.round(Number(value) * 100);
const rupees = (value) => value / 100;
const roundedRatio = (numerator, denominator) => Math.floor((numerator + denominator / 2) / denominator);

function allocateDiscount(discount, lines) {
  const total = lines.reduce((sum, line) => sum + line.grossPaise, 0);
  if (discount > total) return null;
  if (discount === 0 || total === 0) return lines.map(() => 0);

  const denominator = BigInt(total);
  const allocations = lines.map((line) => Number(BigInt(discount) * BigInt(line.grossPaise) / denominator));
  let remainder = discount - allocations.reduce((sum, value) => sum + value, 0);
  const ranked = lines.map((line, index) => ({
    index,
    fraction: BigInt(discount) * BigInt(line.grossPaise) % denominator,
    capacity: line.grossPaise - allocations[index],
  })).sort((a, b) => (a.fraction === b.fraction ? a.index - b.index : a.fraction > b.fraction ? -1 : 1));

  for (const entry of ranked) {
    if (!remainder) break;
    if (entry.capacity > 0) {
      allocations[entry.index] += 1;
      remainder -= 1;
    }
  }
  return allocations;
}

export function calculateBillingTotals(items, taxMode, billDiscount) {
  if (!['inclusive', 'exclusive'].includes(taxMode)) {
    return { valid: false, error: 'Choose a tax pricing mode.' };
  }
  const billDiscountPaise = paise(billDiscount || 0);
  if (!Number.isSafeInteger(billDiscountPaise) || billDiscountPaise < 0) {
    return { valid: false, error: 'Bill discount must be a non-negative amount.' };
  }

  const lines = [];
  for (const item of items) {
    const quantity = Number(item.quantity);
    const pricePaise = paise(item.product.price);
    const discountPaise = paise(item.discountAmount || 0);
    const taxRate = Number(item.taxRate);
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { valid: false, error: `Enter a whole-number quantity for ${item.product.name}.` };
    }
    if (!Number.isSafeInteger(pricePaise) || pricePaise < 0 ||
      !Number.isSafeInteger(discountPaise) || discountPaise < 0) {
      return { valid: false, error: 'Prices and discounts must be valid amounts.' };
    }
    if (!TAX_RATES.has(taxRate)) return { valid: false, error: 'Choose a supported GST rate.' };
    const subtotalPaise = pricePaise * quantity;
    if (!Number.isSafeInteger(subtotalPaise) || discountPaise > subtotalPaise) {
      return { valid: false, error: `Discount cannot exceed the line total for ${item.product.name}.` };
    }
    lines.push({
      ...item,
      subtotalPaise,
      itemDiscountPaise: discountPaise,
      grossPaise: subtotalPaise - discountPaise,
    });
  }

  const billDiscounts = allocateDiscount(billDiscountPaise, lines);
  if (!billDiscounts) return { valid: false, error: 'Bill discount cannot exceed the items total.' };
  const calculated = lines.map((line, index) => {
    const billDiscountPaiseForLine = billDiscounts[index];
    const discountedGross = line.grossPaise - billDiscountPaiseForLine;
    const taxablePaise = taxMode === 'inclusive'
      ? roundedRatio(discountedGross * 100, 100 + Number(line.taxRate))
      : discountedGross;
    const taxPaise = taxMode === 'inclusive'
      ? discountedGross - taxablePaise
      : roundedRatio(discountedGross * Number(line.taxRate), 100);
    return {
      ...line,
      billDiscountPaise: billDiscountPaiseForLine,
      taxablePaise,
      taxPaise,
      totalPaise: taxMode === 'inclusive' ? discountedGross : discountedGross + taxPaise,
    };
  });
  const totalPaise = calculated.reduce((sum, line) => sum + line.totalPaise, 0);
  if (!Number.isSafeInteger(totalPaise)) return { valid: false, error: 'Invoice amount is too large.' };

  return {
    valid: true,
    lines: calculated.map((line) => ({
      ...line,
      itemDiscount: rupees(line.itemDiscountPaise),
      billDiscount: rupees(line.billDiscountPaise),
      taxableAmount: rupees(line.taxablePaise),
      tax: rupees(line.taxPaise),
      total: rupees(line.totalPaise),
    })),
    subtotal: rupees(calculated.reduce((sum, line) => sum + line.subtotalPaise, 0)),
    itemDiscount: rupees(calculated.reduce((sum, line) => sum + line.itemDiscountPaise, 0)),
    billDiscount: rupees(billDiscountPaise),
    discountTotal: rupees(calculated.reduce((sum, line) => sum + line.itemDiscountPaise + line.billDiscountPaise, 0)),
    taxableAmount: rupees(calculated.reduce((sum, line) => sum + line.taxablePaise, 0)),
    taxAmount: rupees(calculated.reduce((sum, line) => sum + line.taxPaise, 0)),
    total: rupees(totalPaise),
  };
}

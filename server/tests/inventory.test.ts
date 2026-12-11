import { describe, expect, it } from 'vitest';
import { InventoryItem } from '../src/models/InventoryItem.js';

describe('inventory item validation', () => {
  const validItem = {
    name: 'Generator diesel',
    category: 'Fuel',
    itemType: 'supply',
    unit: 'litres',
    location: 'Generator store'
  };

  it('accepts fractional supply quantities', () => {
    const item = new InventoryItem({ ...validItem, quantity: 12.5 });
    expect(item.validateSync()).toBeUndefined();
  });

  it('rejects negative quantities and stock movements without a reason or actor', () => {
    const item = new InventoryItem({
      ...validItem,
      quantity: -1,
      movements: [{ quantityChange: -1 }]
    });
    const error = item.validateSync();
    expect(error?.errors.quantity).toBeDefined();
    expect(error?.errors['movements.0.reason']).toBeDefined();
    expect(error?.errors['movements.0.actorId']).toBeDefined();
  });
});

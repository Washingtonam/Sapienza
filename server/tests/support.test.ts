import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { SupportTicket } from '../src/models/SupportTicket.js';

describe('support ticket privacy', () => {
  const submitterId = new Types.ObjectId();
  const ticketData = {
    submitterId,
    category: 'complaint',
    subject: 'A school concern',
    description: 'Details about a concern that needs school follow-up.'
  };

  it('omits submitter identity from anonymous ticket responses', () => {
    const ticket = new SupportTicket({ ...ticketData, anonymous: true });
    expect(ticket.toJSON()).not.toHaveProperty('submitterId');
  });

  it('retains the submitter identity for non-anonymous tickets', () => {
    const ticket = new SupportTicket({ ...ticketData, anonymous: false });
    expect(String(ticket.toJSON().submitterId)).toBe(String(submitterId));
  });
});

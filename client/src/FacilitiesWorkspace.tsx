import { useEffect, useState } from 'react';
import {
  adjustInventoryItem,
  createInventoryItem,
  createMaintenanceRequest,
  inventoryItems,
  maintenanceAssignees,
  maintenanceRequests,
  myMaintenanceRequests,
  updateInventoryItem,
  updateMaintenanceRequest,
  type InventoryItemRecord,
  type MaintenanceRequestRecord,
  type MaintenanceStatus,
  type SessionUser,
  type SupportPerson
} from './api';
import './facilities-workspace.css';

type View = 'inventory' | 'maintenance';
type InventoryDraft = { name: string; assetTag: string; category: string; itemType: 'asset' | 'supply'; quantity: string; unit: string; location: string; condition: InventoryItemRecord['condition']; reorderLevel: string; notes: string };
type RequestDraft = { title: string; category: string; location: string; description: string; priority: MaintenanceRequestRecord['priority']; assetId: string; estimatedCost: string };
type RequestUpdateDraft = { status: MaintenanceStatus; assignedTo: string; estimatedCost: string; actualCost: string; note: string };

const emptyInventoryDraft: InventoryDraft = { name: '', assetTag: '', category: '', itemType: 'asset', quantity: '1', unit: 'unit', location: '', condition: 'good', reorderLevel: '0', notes: '' };
const emptyRequestDraft: RequestDraft = { title: '', category: '', location: '', description: '', priority: 'normal', assetId: '', estimatedCost: '' };
const statusNames: Record<MaintenanceStatus, string> = { submitted: 'Submitted', approved: 'Approved', in_progress: 'In progress', completed: 'Completed', rejected: 'Rejected' };
const nextStatuses: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  submitted: ['approved', 'rejected'],
  approved: ['in_progress', 'rejected'],
  in_progress: ['completed', 'rejected'],
  completed: [],
  rejected: []
};

function errorText(error: unknown, fallback: string) { return error instanceof Error ? error.message : fallback; }
function personName(person?: SupportPerson | null) { return person ? `${person.firstName} ${person.lastName}` : 'Unassigned'; }

export function FacilitiesWorkspace({ view, user }: { view: View; user: SessionUser }) {
  const permissions = user.roles?.flatMap((role) => role.permissions) ?? [];
  const canManageInventory = permissions.includes('inventory:manage');
  const canReadInventory = permissions.includes('inventory:read') || canManageInventory;
  const canManageMaintenance = permissions.includes('maintenance:manage');
  const canSubmitMaintenance = permissions.includes('maintenance:submit');
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [ownRequests, setOwnRequests] = useState<MaintenanceRequestRecord[]>([]);
  const [queue, setQueue] = useState<MaintenanceRequestRecord[]>([]);
  const [assignees, setAssignees] = useState<SupportPerson[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RequestUpdateDraft>>({});
  const [inventoryDraft, setInventoryDraft] = useState<InventoryDraft>(emptyInventoryDraft);
  const [requestDraft, setRequestDraft] = useState<RequestDraft>(emptyRequestDraft);
  const [selectedItem, setSelectedItem] = useState('');
  const [quantityChange, setQuantityChange] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const itemRequest = canReadInventory ? inventoryItems() : Promise.resolve({ items: [] });
    const ownRequest = view === 'maintenance' && canSubmitMaintenance ? myMaintenanceRequests() : Promise.resolve({ requests: [] });
    const managerRequests = view === 'maintenance' && canManageMaintenance ? maintenanceRequests() : Promise.resolve({ requests: [] });
    const managerAssignees = view === 'maintenance' && canManageMaintenance ? maintenanceAssignees() : Promise.resolve({ assignees: [] });
    Promise.all([itemRequest, ownRequest, managerRequests, managerAssignees])
      .then(([itemData, ownData, queueData, assigneeData]) => {
        if (!active) return;
        setItems(itemData.items);
        setOwnRequests(ownData.requests);
        setQueue(queueData.requests);
        setAssignees(assigneeData.assignees);
        setDrafts(Object.fromEntries(queueData.requests.map((request) => [request._id, {
          status: request.status,
          assignedTo: request.assignedTo?._id ?? '',
          estimatedCost: request.estimatedCost?.toString() ?? '',
          actualCost: request.actualCost?.toString() ?? '',
          note: ''
        }])));
      })
      .catch((loadError) => { if (active) setError(errorText(loadError, 'Unable to load facilities records')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canReadInventory, canManageMaintenance, canSubmitMaintenance, view, reloadKey]);

  async function submitInventory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      await createInventoryItem({
        ...inventoryDraft,
        assetTag: inventoryDraft.assetTag || undefined,
        quantity: Number(inventoryDraft.quantity),
        reorderLevel: Number(inventoryDraft.reorderLevel),
        notes: inventoryDraft.notes || undefined
      });
      setInventoryDraft(emptyInventoryDraft);
      setMessage('Inventory record created.');
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to create inventory record')); }
    finally { setSaving(false); }
  }

  async function adjustStock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      await adjustInventoryItem(selectedItem, { quantityChange: Number(quantityChange), reason: adjustmentReason });
      setQuantityChange(''); setAdjustmentReason('');
      setMessage('Stock adjustment recorded.');
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to adjust stock')); }
    finally { setSaving(false); }
  }

  async function archiveItem(item: InventoryItemRecord) {
    setSavingId(item._id); setError(''); setMessage('');
    try {
      await updateInventoryItem(item._id, { active: !item.active });
      setMessage(`${item.name} ${item.active ? 'archived' : 'restored'}.`);
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to update inventory item')); }
    finally { setSavingId(''); }
  }

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const request = await createMaintenanceRequest({
        ...requestDraft,
        assetId: requestDraft.assetId || undefined,
        estimatedCost: requestDraft.estimatedCost === '' ? undefined : Number(requestDraft.estimatedCost)
      });
      setRequestDraft(emptyRequestDraft);
      setMessage(`Request ${request.request._id.slice(-6).toUpperCase()} submitted for review.`);
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to submit maintenance request')); }
    finally { setSaving(false); }
  }

  async function updateRequest(request: MaintenanceRequestRecord) {
    const draft = drafts[request._id];
    if (!draft) return;
    setSavingId(request._id); setError(''); setMessage('');
    try {
      await updateMaintenanceRequest(request._id, {
        status: draft.status,
        assignedTo: draft.assignedTo || null,
        ...(draft.estimatedCost === '' ? {} : { estimatedCost: Number(draft.estimatedCost) }),
        ...(draft.status === 'completed' && draft.actualCost !== '' ? { actualCost: Number(draft.actualCost) } : {}),
        ...(draft.note.trim() ? { note: draft.note.trim() } : {})
      });
      setMessage('Maintenance request updated and logged.');
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to update maintenance request')); }
    finally { setSavingId(''); }
  }

  if (view === 'inventory' && !canReadInventory) return <p className="facilities-message facilities-error" role="alert">You do not have permission to view inventory.</p>;
  if (view === 'maintenance' && !canSubmitMaintenance && !canManageMaintenance) return <p className="facilities-message facilities-error" role="alert">You do not have permission to access maintenance requests.</p>;

  return <section className="facilities-workspace">
    <header className="facilities-heading"><div><small>{view === 'inventory' ? 'SCHOOL ASSETS & SUPPLIES' : 'FACILITIES OPERATIONS'}</small><h2>{view === 'inventory' ? 'Inventory register' : 'Maintenance requests'}</h2><p>{view === 'inventory' ? 'Track equipment, supplies, locations, and stock movements.' : canSubmitMaintenance ? 'Report repairs and follow requests through approval and completion.' : 'Review, assign, and update requests through completion.'}</p></div></header>
    {error && <p className="facilities-message facilities-error" role="alert">{error}</p>}
    {message && <p className="facilities-message" role="status">{message}</p>}
    {loading ? <p className="facilities-message" aria-live="polite">Loading facilities records...</p> : view === 'inventory' ? <>
      {canManageInventory && <div className="facilities-forms">
        <form className="facilities-form" onSubmit={submitInventory}>
          <h3>Add inventory item</h3>
          <label>Name<input value={inventoryDraft.name} onChange={(event) => setInventoryDraft({ ...inventoryDraft, name: event.target.value })} maxLength={120} required /></label>
          <label>Asset tag (optional)<input value={inventoryDraft.assetTag} onChange={(event) => setInventoryDraft({ ...inventoryDraft, assetTag: event.target.value })} maxLength={40} /></label>
          <label>Category<input placeholder="Furniture, generator, diesel..." value={inventoryDraft.category} onChange={(event) => setInventoryDraft({ ...inventoryDraft, category: event.target.value })} maxLength={80} required /></label>
          <label>Type<select value={inventoryDraft.itemType} onChange={(event) => setInventoryDraft({ ...inventoryDraft, itemType: event.target.value as InventoryDraft['itemType'] })}><option value="asset">Asset</option><option value="supply">Supply</option></select></label>
          <label>Quantity<input type="number" min="0" step="0.001" value={inventoryDraft.quantity} onChange={(event) => setInventoryDraft({ ...inventoryDraft, quantity: event.target.value })} required /></label>
          <label>Unit<input value={inventoryDraft.unit} onChange={(event) => setInventoryDraft({ ...inventoryDraft, unit: event.target.value })} placeholder="piece, litre, box..." maxLength={30} required /></label>
          <label>Location<input value={inventoryDraft.location} onChange={(event) => setInventoryDraft({ ...inventoryDraft, location: event.target.value })} maxLength={120} required /></label>
          <label>Condition<select value={inventoryDraft.condition} onChange={(event) => setInventoryDraft({ ...inventoryDraft, condition: event.target.value as InventoryItemRecord['condition'] })}><option value="excellent">Excellent</option><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option><option value="needs_repair">Needs repair</option></select></label>
          <label>Low-stock alert level<input type="number" min="0" step="0.001" value={inventoryDraft.reorderLevel} onChange={(event) => setInventoryDraft({ ...inventoryDraft, reorderLevel: event.target.value })} required /></label>
          <label className="facilities-wide">Notes<textarea value={inventoryDraft.notes} onChange={(event) => setInventoryDraft({ ...inventoryDraft, notes: event.target.value })} maxLength={1000} rows={2} /></label>
          <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Add item'}</button>
        </form>
        <form className="facilities-form facilities-adjustment" onSubmit={adjustStock}>
          <h3>Record stock movement</h3>
          <p>Use a positive quantity for stock received and a negative quantity for usage, damage, or disposal. Every movement requires a reason.</p>
          <label>Item<select value={selectedItem} onChange={(event) => setSelectedItem(event.target.value)} required><option value="">Select item</option>{items.filter((item) => item.active).map((item) => <option key={item._id} value={item._id}>{item.name} · {item.quantity} {item.unit}</option>)}</select></label>
          <label>Quantity change<input type="number" step="0.001" value={quantityChange} onChange={(event) => setQuantityChange(event.target.value)} required /></label>
          <label className="facilities-wide">Reason<input value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} minLength={3} maxLength={500} required /></label>
          <button type="submit" disabled={saving || !items.some((item) => item.active)}>{saving ? 'Recording...' : 'Record movement'}</button>
        </form>
      </div>}
      <div className="facilities-table-wrap"><table className="facilities-table"><thead><tr><th>Item</th><th>Category / type</th><th>Quantity</th><th>Location</th><th>Condition</th><th>Stock</th>{canManageInventory && <th></th>}</tr></thead><tbody>{items.map((item) => <tr key={item._id} className={!item.active ? 'facilities-archived' : ''}>
        <td><strong>{item.name}</strong><small>{item.assetTag ?? 'No asset tag'}</small></td>
        <td>{item.category}<small>{item.itemType}</small></td><td>{item.quantity} {item.unit}</td><td>{item.location}</td><td>{item.condition.replace('_', ' ')}</td>
        <td>{item.active && item.reorderLevel > 0 && item.quantity <= item.reorderLevel ? <strong className="facilities-low-stock">Low stock</strong> : item.active ? 'In stock' : 'Archived'}</td>
        {canManageInventory && <td><button type="button" className="facilities-secondary-button" disabled={savingId === item._id} onClick={() => void archiveItem(item)}>{item.active ? 'Archive' : 'Restore'}</button></td>}
      </tr>)}</tbody></table>{!items.length && <p className="facilities-message">No inventory items have been added.</p>}</div>
      {items.some((item) => item.movements.length) && <details className="facilities-history"><summary>Recent stock movements</summary>{items.filter((item) => item.movements.length).map((item) => <section key={item._id}><h3>{item.name}</h3><ul>{[...item.movements].reverse().slice(0, 10).map((movement) => <li key={movement._id}><strong>{movement.quantityChange > 0 ? '+' : ''}{movement.quantityChange} {item.unit}</strong> · {movement.reason} · {new Date(movement.createdAt).toLocaleString()}</li>)}</ul></section>)}</details>}
    </> : <>
      {canSubmitMaintenance && <form className="facilities-form facilities-request-form" onSubmit={submitRequest}>
        <h3>Submit a maintenance request</h3>
        <label>Issue title<input value={requestDraft.title} onChange={(event) => setRequestDraft({ ...requestDraft, title: event.target.value })} minLength={4} maxLength={120} required /></label>
        <label>Category<input placeholder="Electrical, plumbing, furniture..." value={requestDraft.category} onChange={(event) => setRequestDraft({ ...requestDraft, category: event.target.value })} maxLength={80} required /></label>
        <label>Location<input value={requestDraft.location} onChange={(event) => setRequestDraft({ ...requestDraft, location: event.target.value })} maxLength={120} required /></label>
        <label>Priority<select value={requestDraft.priority} onChange={(event) => setRequestDraft({ ...requestDraft, priority: event.target.value as RequestDraft['priority'] })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
        <label>Related asset (optional)<select value={requestDraft.assetId} onChange={(event) => setRequestDraft({ ...requestDraft, assetId: event.target.value })}><option value="">Not linked to an inventory item</option>{items.filter((item) => item.active).map((item) => <option key={item._id} value={item._id}>{item.name}{item.assetTag ? ` · ${item.assetTag}` : ''}</option>)}</select></label>
        {canManageMaintenance && <label>Estimated cost (optional)<input type="number" min="0" step="0.01" value={requestDraft.estimatedCost} onChange={(event) => setRequestDraft({ ...requestDraft, estimatedCost: event.target.value })} /></label>}
        <label className="facilities-wide">Description<textarea value={requestDraft.description} onChange={(event) => setRequestDraft({ ...requestDraft, description: event.target.value })} minLength={10} maxLength={5000} rows={4} required /></label>
        <button type="submit" disabled={saving}>{saving ? 'Submitting...' : 'Submit request'}</button>
      </form>}
      {canManageMaintenance && <section className="facilities-requests"><header><small>APPROVAL & FOLLOW-UP</small><h3>Maintenance queue ({queue.length})</h3></header>{queue.map((request) => {
        const draft = drafts[request._id] ?? { status: request.status, assignedTo: request.assignedTo?._id ?? '', estimatedCost: request.estimatedCost?.toString() ?? '', actualCost: '', note: '' };
        const options = [request.status, ...nextStatuses[request.status]];
        return <article className="facilities-request-card" key={request._id}>
          <header><div><small>{request.priority.toUpperCase()} · {request.category} · {request.location}</small><h4>{request.title}</h4></div><span className={`facilities-status facilities-status-${request.status}`}>{statusNames[request.status]}</span></header>
          <p>{request.description}</p><small>Submitted by {personName(request.requestedBy)} · {new Date(request.createdAt).toLocaleString()}{request.assetId ? ` · Asset: ${request.assetId.name}` : ''}</small>
          <div className="facilities-request-events">{request.events.map((event) => <p key={event._id}><strong>{event.action.replace('_', ' ')}</strong> · {new Date(event.createdAt).toLocaleString()}{event.note ? ` — ${event.note}` : ''}{event.estimatedCost !== undefined ? ` · Estimate ${event.estimatedCost}` : ''}{event.actualCost !== undefined ? ` · Cost ${event.actualCost}` : ''}</p>)}</div>
          {request.status !== 'completed' && request.status !== 'rejected' && <form className="facilities-update-form" onSubmit={(event) => { event.preventDefault(); void updateRequest(request); }}>
            <label>Status<select value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [request._id]: { ...draft, status: event.target.value as MaintenanceStatus } }))}>{options.map((status) => <option key={status} value={status}>{statusNames[status]}</option>)}</select></label>
            <label>Assign to<select value={draft.assignedTo} onChange={(event) => setDrafts((current) => ({ ...current, [request._id]: { ...draft, assignedTo: event.target.value } }))}><option value="">Unassigned</option>{assignees.map((person) => <option key={person._id} value={person._id}>{personName(person)}</option>)}</select></label>
            <label>Estimated cost<input type="number" min="0" step="0.01" value={draft.estimatedCost} onChange={(event) => setDrafts((current) => ({ ...current, [request._id]: { ...draft, estimatedCost: event.target.value } }))} /></label>
            {draft.status === 'completed' && <label>Actual cost<input type="number" min="0" step="0.01" value={draft.actualCost} onChange={(event) => setDrafts((current) => ({ ...current, [request._id]: { ...draft, actualCost: event.target.value } }))} /></label>}
            {(draft.status === 'completed' || draft.status === 'rejected') && <label className="facilities-wide">{draft.status === 'completed' ? 'Completion note' : 'Rejection reason'}<textarea value={draft.note} onChange={(event) => setDrafts((current) => ({ ...current, [request._id]: { ...draft, note: event.target.value } }))} minLength={1} maxLength={2000} required /></label>}
            <button type="submit" disabled={savingId === request._id}>{savingId === request._id ? 'Saving...' : 'Save update'}</button>
          </form>}
        </article>;
      })}{!queue.length && <p className="facilities-message">No maintenance requests are in the queue.</p>}</section>}
      {canSubmitMaintenance && <section className="facilities-requests"><header><small>REQUEST HISTORY</small><h3>My requests ({ownRequests.length})</h3></header>{ownRequests.map((request) => <article className="facilities-request-card" key={request._id}>
        <header><div><small>{request.priority.toUpperCase()} · {request.category} · {request.location}</small><h4>{request.title}</h4></div><span className={`facilities-status facilities-status-${request.status}`}>{statusNames[request.status]}</span></header>
        <p>{request.description}</p>{request.estimatedCost !== undefined && <small>Estimated cost: {request.estimatedCost}</small>}{request.actualCost !== undefined && <small>Recorded cost: {request.actualCost}</small>}
        <div className="facilities-request-events">{request.events.map((event) => <p key={event._id}><strong>{event.action.replace('_', ' ')}</strong> · {new Date(event.createdAt).toLocaleString()}{event.note ? ` — ${event.note}` : ''}{event.estimatedCost !== undefined ? ` · Estimate ${event.estimatedCost}` : ''}{event.actualCost !== undefined ? ` · Cost ${event.actualCost}` : ''}</p>)}</div>
      </article>)}{!ownRequests.length && <p className="facilities-message">You have not submitted any maintenance requests.</p>}</section>}
    </>}
  </section>;
}

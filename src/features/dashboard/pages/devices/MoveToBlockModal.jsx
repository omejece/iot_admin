import { useEffect, useMemo, useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { useMoveDevicesToBlockMutation } from './deviceApiSlice';

const MAX_IMEIS = 500;

// "a, b\nc;d" -> ["a","b","c","d"], duplicates removed, order kept.
export const parseImeis = (text) => {
    const seen = new Set();
    const out = [];
    String(text || '').split(/[\s,;]+/).forEach((raw) => {
        const imei = raw.trim();
        if (imei && !seen.has(imei)) {
            seen.add(imei);
            out.push(imei);
        }
    });
    return out;
};

const errorText = (err) => {
    if (err?.status === 403) return 'Your session has expired. Please sign in again.';
    if (err?.status === 'FETCH_ERROR') return 'Could not reach the server. Check your connection and try again.';
    const m = err?.data?.message;
    if (typeof m === 'string' && m.trim()) return m;
    return 'Nothing was moved. Please try again.';
};

/**
 * Move meters to another block (PUT /admin/device/move_block).
 *
 * props:
 *   show, onHide
 *   initialImeis   IMEIs to start with (e.g. the meters ticked in the list)
 *   merchantId     when every meter belongs to one merchant, that merchant's blocks are listed first
 *   blocks         all blocks [{ id, name, reference, merchant_id }]
 *   merchants      [{ id, name }] for labelling blocks
 *   onDone(result) called after a successful move with the response data
 */
const MoveToBlockModal = ({ show, onHide, initialImeis = [], merchantId = null, blocks = [], merchants = [], onDone }) => {
    const [moveDevices, { isLoading }] = useMoveDevicesToBlockMutation();
    const [imeiText, setImeiText] = useState('');
    const [target, setTarget] = useState('');
    const [fromBlock, setFromBlock] = useState('');
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);

    // Reset each time the form opens.
    useEffect(() => {
        if (show) {
            setImeiText(initialImeis.join(', '));
            setTarget('');
            setFromBlock('');
            setError('');
            setResult(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [show]);

    const imeis = useMemo(() => parseImeis(imeiText), [imeiText]);
    const tooMany = imeis.length > MAX_IMEIS;

    const merchantName = (id) => merchants.find((m) => String(m.id) === String(id))?.name || `Merchant ${id}`;

    // Every block, grouped by merchant; the meters' own merchant (when known) comes first.
    const groups = useMemo(() => {
        const list = blocks || [];
        const byMerchant = new Map();
        list.forEach((b) => {
            const key = String(b.merchant_id ?? '');
            if (!byMerchant.has(key)) byMerchant.set(key, []);
            byMerchant.get(key).push(b);
        });
        return [...byMerchant.entries()]
            .map(([mid, items]) => ({
                mid,
                own: !!merchantId && mid === String(merchantId),
                label: (mid ? merchantName(mid) : 'No merchant') + (merchantId && mid === String(merchantId) ? " (meters' merchant)" : ''),
                items: items.sort((a, b) => String(a.name).localeCompare(String(b.name))),
            }))
            .sort((a, b) => (b.own - a.own) || a.label.localeCompare(b.label));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [blocks, merchants, merchantId]);

    const targetBlock = (blocks || []).find((b) => b.reference === target);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        if (!imeis.length) return setError('Enter at least one IMEI.');
        if (tooMany) return setError(`You can move at most ${MAX_IMEIS} meters at once; this list has ${imeis.length}.`);
        if (!target) return setError('Choose the block to move the meters to.');
        if (fromBlock && fromBlock === target) return setError('The "only from" block is the same as the target block.');
        try {
            const resp = await moveDevices({
                imeis: imeis.join(','),
                block_reference: target,
                from_block_reference: fromBlock || undefined,
            }).unwrap();
            if (resp?.success === false) throw Object.assign(new Error(resp.message), { data: resp });
            const data = resp?.data || {};
            setResult({ message: resp?.message, ...data });
            onDone?.(data);
        } catch (err) {
            setError(errorText(err));
        }
    };

    const blockOptions = (exclude) => groups.map((g) => (
        <optgroup key={g.mid || 'none'} label={g.label}>
            {g.items.filter((b) => b.reference !== exclude).map((b) => (
                <option key={b.reference} value={b.reference}>{b.name}</option>
            ))}
        </optgroup>
    ));

    return (
        <Modal show={show} onHide={isLoading ? undefined : onHide} size="lg">
            <Modal.Header closeButton={!isLoading}>
                <Modal.Title>{result ? 'Move result' : 'Move meters to another block'}</Modal.Title>
            </Modal.Header>

            {result ? (
                <Modal.Body>
                    <div className="ow-move-result">
                        <div className="ow-move-result__stats">
                            <div className="is-success"><b>{result.moved?.length || 0}</b><span>moved</span></div>
                            <div className="is-warning"><b>{result.skipped?.length || 0}</b><span>skipped</span></div>
                            <div className="is-danger"><b>{result.not_found?.length || 0}</b><span>not found</span></div>
                        </div>
                        {result.target_block ? (
                            <p className="ow-move-result__target">
                                Target block: <b>{result.target_block.name}</b>
                            </p>
                        ) : null}

                        {result.skipped?.length ? (
                            <>
                                <h6>Skipped</h6>
                                <ul className="ow-move-result__list">
                                    {result.skipped.map((s) => (
                                        <li key={s.imei}><code>{s.imei}</code><span>{s.reason}</span></li>
                                    ))}
                                </ul>
                            </>
                        ) : null}

                        {result.not_found?.length ? (
                            <>
                                <h6>Not found</h6>
                                <p className="ow-move-result__codes">
                                    {result.not_found.map((imei) => <code key={imei}>{imei}</code>)}
                                </p>
                            </>
                        ) : null}

                        {result.moved?.length ? (
                            <details>
                                <summary>Moved meters ({result.moved.length})</summary>
                                <p className="ow-move-result__codes">
                                    {result.moved.map((m) => <code key={m.imei}>{m.imei}</code>)}
                                </p>
                            </details>
                        ) : null}
                    </div>
                    <Button variant="primary" className="w-100 mt-3" onClick={onHide}>Done</Button>
                </Modal.Body>
            ) : (
                <Modal.Body>
                    <Form onSubmit={handleSubmit}>
                        <Form.Group className="mb-3" controlId="move-imeis">
                            <Form.Label>Meter IMEIs</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={5}
                                value={imeiText}
                                onChange={(e) => setImeiText(e.target.value)}
                                placeholder="Paste IMEIs separated by commas, e.g. 6125050001, 6125050002, 6125050003"
                                className="ow-mono"
                                autoFocus={!initialImeis.length}
                            />
                            <Form.Text className={tooMany ? 'text-danger' : 'text-muted'}>
                                {imeis.length
                                    ? `${imeis.length} meter${imeis.length > 1 ? 's' : ''}${tooMany ? ` (more than ${MAX_IMEIS})` : ''}. Commas, spaces or new lines all work; duplicates are ignored.`
                                    : 'Commas, spaces or new lines all work; duplicates are ignored.'}
                            </Form.Text>
                        </Form.Group>

                        <Form.Group className="mb-3" controlId="move-target">
                            <Form.Label>Move to block</Form.Label>
                            <Form.Select className="form-control" value={target} onChange={(e) => setTarget(e.target.value)} required>
                                <option value="">-- Select block --</option>
                                {blockOptions(null)}
                            </Form.Select>
                            <Form.Text className="text-muted">
                                {targetBlock && merchantId && String(targetBlock.merchant_id) !== String(merchantId)
                                    ? `This block belongs to ${merchantName(targetBlock.merchant_id)}, not ${merchantName(merchantId)}, the meters' merchant.`
                                    : `All ${(blocks || []).length} blocks, grouped by merchant.`}
                            </Form.Text>
                        </Form.Group>

                        <Form.Group className="mb-3" controlId="move-from">
                            <Form.Label>Only move meters currently in <span className="text-muted">(optional)</span></Form.Label>
                            <Form.Select className="form-control" value={fromBlock} onChange={(e) => setFromBlock(e.target.value)}>
                                <option value="">Any block</option>
                                {blockOptions(target)}
                            </Form.Select>
                            <Form.Text className="text-muted">
                                A safety check: meters that aren't in this block are skipped, so a mistyped IMEI can't move the wrong meter.
                            </Form.Text>
                        </Form.Group>

                        {error ? <div className="alert alert-danger py-2">{error}</div> : null}

                        <Button variant="primary" type="submit" disabled={isLoading || !imeis.length || tooMany || !target}>
                            {isLoading
                                ? <><i className="fas fa-spinner fa-spin" /> Moving…</>
                                : <>Move {imeis.length || ''} meter{imeis.length === 1 ? '' : 's'}{targetBlock ? ` to ${targetBlock.name}` : ''}</>}
                        </Button>
                    </Form>
                </Modal.Body>
            )}
        </Modal>
    );
};

export default MoveToBlockModal;

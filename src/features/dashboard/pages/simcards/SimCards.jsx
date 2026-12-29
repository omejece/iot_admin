import "../devices/device.css";
import "../blocks/blockList.css";
import "./simcards.css";
import { useEffect, useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';
import { useGetSimcardsQuery, useUploadSimcardsMutation, useDeleteSimcardMutation } from './simcardApiSlice';
import { Kpi } from '../devices/detailUi';

const PAGE_SIZE = 50;
const MAX_FILE_MB = 10;

const pageWindow = (page, totalPages) => {
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) pages.push(p);
        else if (pages[pages.length - 1] !== null) pages.push(null);
    }
    return pages;
};

const statusTone = (s) => {
    const v = String(s || '').toLowerCase();
    if (!v) return '';
    if (/activ|live|connected/.test(v)) return 'ow-pill--success';
    if (/suspend|barr|block|inactiv|terminat|disconn/.test(v)) return 'ow-pill--danger';
    return 'ow-pill--muted';
};

const errorText = (err) => err?.data?.message || err?.error || (err?.status ? `The server answered ${err.status}` : 'The file could not be uploaded');

// SIM card lines: upload the network's Excel line list, search it, see which meter has each SIM.
const SimCards = () => {
    const navigate = useNavigate();
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [inUse, setInUse] = useState('');
    const [page, setPage] = useState(1);

    const { data, isLoading, isFetching, isError, refetch } = useGetSimcardsQuery({ search, inUse, page, limit: PAGE_SIZE });
    // Counts for the cards: ask for one row and read meta.total.
    const { data: allResp, refetch: refetchAll } = useGetSimcardsQuery({ page: 1, limit: 1 });
    const { data: usedResp, refetch: refetchUsed } = useGetSimcardsQuery({ inUse: 'yes', page: 1, limit: 1 });
    const [uploadSimcards, { isLoading: isUploading }] = useUploadSimcardsMutation();
    const [deleteSimcard] = useDeleteSimcardMutation();

    const [showUpload, setShowUpload] = useState(false);
    const [file, setFile] = useState(null);
    const [fileError, setFileError] = useState('');
    const [applyToDevices, setApplyToDevices] = useState(true);
    const [uploadError, setUploadError] = useState('');
    const [result, setResult] = useState(null);

    // Search after a short pause in typing.
    useEffect(() => {
        const t = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 400);
        return () => clearTimeout(t);
    }, [searchInput]);

    const rows = data?.data || [];
    const meta = data?.meta || { total: 0, pages: 0 };
    const totalPages = Number(meta.pages) || 0;
    const total = Number(allResp?.meta?.total);
    const used = Number(usedResp?.meta?.total);
    const hasCounts = Number.isFinite(total) && Number.isFinite(used);
    const hasFilters = !!(searchInput || inUse);

    const refreshAll = () => { refetch(); refetchAll(); refetchUsed(); };
    const clearFilters = () => { setSearchInput(''); setSearch(''); setInUse(''); setPage(1); };

    const openUpload = () => {
        setFile(null); setFileError(''); setUploadError(''); setResult(null); setApplyToDevices(true); setShowUpload(true);
    };
    const closeUpload = () => { if (!isUploading) setShowUpload(false); };

    const pickFile = (f) => {
        setUploadError('');
        if (!f) { setFile(null); setFileError(''); return; }
        if (!/\.xlsx$/i.test(f.name)) { setFile(null); setFileError('Choose an .xlsx Excel file.'); return; }
        if (f.size > MAX_FILE_MB * 1024 * 1024) { setFile(null); setFileError(`The file is ${(f.size / 1048576).toFixed(1)} MB; the limit is ${MAX_FILE_MB} MB.`); return; }
        setFileError('');
        setFile(f);
    };

    const handleUpload = async (e) => {
        e.preventDefault();
        if (!file) return;
        setUploadError('');
        const fd = new FormData();
        fd.append('file', file);
        fd.append('apply_to_devices', applyToDevices ? 'true' : 'false');
        try {
            const resp = await uploadSimcards(fd).unwrap();
            if (resp?.success === false) throw Object.assign(new Error(resp.message), { data: resp });
            setResult({ message: resp?.message, ...(resp?.data || {}) });
            setPage(1);
            refreshAll();
        } catch (err) {
            setUploadError(errorText(err));
        }
    };

    const handleDelete = (sim) => {
        Swal.fire({
            title: `Remove ${sim.phone || sim.iccid}?`,
            html: `ICCID <code>${sim.iccid}</code> will be removed from the SIM list.<br/>Meters keep the phone number already saved on them.`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Remove',
            confirmButtonColor: '#dc3545',
        }).then(async (r) => {
            if (!r.isConfirmed) return;
            try {
                await deleteSimcard(sim.iccid).unwrap();
                refreshAll();
            } catch (err) {
                Swal.fire({ icon: 'error', title: 'Could not remove', text: err?.data?.message || '' });
            }
        });
    };

    const skipped = result?.skipped || [];
    const skippedCount = Number(result?.skipped_count ?? skipped.length) || 0;

    return (
        <div className="container-fluid ow-fill bl sc">
            <div className="dd-kpis bl-kpis">
                <Kpi icon="fas fa-sim-card" tone="blue" label="SIM cards" value={hasCounts ? total.toLocaleString() : '—'} hint="In the uploaded line lists" />
                <Kpi icon="fas fa-tachometer-alt" tone="green" label="In a meter" value={hasCounts ? used.toLocaleString() : '—'}
                    hint={hasCounts && total ? `${((used / total) * 100).toFixed(0)}% of SIMs reported by a meter` : 'Reported by a meter'} />
                <Kpi icon="far fa-circle" tone="amber" label="Not in a meter" value={hasCounts ? Math.max(total - used, 0).toLocaleString() : '—'} hint="No meter has reported these yet" />
            </div>

            <div className="card">
                <div className="card-header bl-head">
                    <div className="bl-head__title">
                        <h1 className="card-title">SIM Cards</h1>
                        <span className="bl-head__count">{Number(meta.total || 0).toLocaleString()}</span>
                    </div>
                    <div className="bl-head__actions">
                        <button className="btn btn-secondary" onClick={refreshAll} disabled={isFetching} title="Refresh">
                            <i className={`fas fa-sync-alt ${isFetching ? 'fa-spin' : ''}`} />
                        </button>
                        <button className="btn btn-primary" onClick={openUpload}>
                            <i className="fas fa-file-upload" /> Upload Excel
                        </button>
                    </div>

                    <div className="bl-filters">
                        <div className="bl-search">
                            <i className="fas fa-search" />
                            <input className="form-control" type="search" placeholder="Search phone number or ICCID"
                                value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
                        </div>
                        <select className="form-control" value={inUse} onChange={(e) => { setInUse(e.target.value); setPage(1); }} aria-label="In a meter">
                            <option value="">All SIMs</option>
                            <option value="yes">In a meter</option>
                            <option value="no">Not in a meter</option>
                        </select>
                        {hasFilters && <button className="btn btn-link btn-sm" onClick={clearFilters}>Clear</button>}
                    </div>
                </div>

                <div className={`card-body table-container ${isFetching && !isLoading ? 'is-refreshing' : ''}`}>
                    <table className="table bl-table">
                        <thead>
                            <tr>
                                <th>Phone number</th>
                                <th>ICCID</th>
                                <th>Type</th>
                                <th>Status</th>
                                <th>Meter(s)</th>
                                <th aria-label="Actions" />
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? [0, 1, 2, 3, 4].map((i) => <tr key={i} className="bl-skel"><td colSpan={6}><span /></td></tr>)
                                : isError ? <tr><td colSpan={6} className="ow-table-empty">Could not load SIM cards. <button className="btn btn-link p-0" onClick={refetch}>Try again</button></td></tr>
                                : !rows.length ? <tr><td colSpan={6} className="ow-table-empty">
                                    {hasFilters ? 'No SIM cards match these filters.' : <>No SIM cards yet. <button className="btn btn-link p-0" onClick={openUpload}>Upload the network's line list</button> to add them.</>}
                                </td></tr>
                                : rows.map((x) => (
                                    <tr key={x.iccid}>
                                        <td>
                                            <div className="bl-name">
                                                <span className={`bl-name__icon ${x.devices?.length ? 'is-online' : ''}`}><i className="fas fa-sim-card" /></span>
                                                <div>
                                                    <div className="bl-name__title ow-mono">{x.phone || '—'}</div>
                                                    {x.name ? <div className="bl-name__ref">{x.name}</div> : null}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="ow-mono sc-iccid">{x.iccid}</td>
                                        <td>{x.business_type || <span className="ow-muted">—</span>}</td>
                                        <td>{x.status ? <span className={`ow-pill ${statusTone(x.status)}`}>{x.status}</span> : <span className="ow-muted">—</span>}</td>
                                        <td>
                                            {x.devices?.length
                                                ? <div className="sc-devices">{x.devices.map((imei) => (
                                                    <a key={imei} className="ow-mono" href={`/dashboard/device_detail/${imei}`}
                                                        onClick={(e) => { e.preventDefault(); navigate(`/dashboard/device_detail/${imei}`); }}>{imei}</a>
                                                ))}</div>
                                                : <span className="ow-muted">Not in a meter</span>}
                                        </td>
                                        <td className="text-end">
                                            <button className="btn btn-sm btn-link text-danger" onClick={() => handleDelete(x)} title="Remove from the SIM list" aria-label={`Remove ${x.iccid}`}>
                                                <i className="fas fa-trash" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                        </tbody>
                    </table>
                </div>

                <div className="card-footer ow-pager">
                    <div className="ow-pager__info">
                        {meta.total
                            ? <>Showing <b>{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, meta.total)}</b> of <b>{Number(meta.total).toLocaleString()}</b> SIM card{meta.total === 1 ? '' : 's'}</>
                            : (isLoading ? 'Loading…' : 'No SIM cards')}
                    </div>
                    {totalPages > 1 && (
                        <div className="ow-pager__controls">
                            <button className="btn btn-sm btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
                                <i className="fas fa-chevron-left" />
                            </button>
                            {pageWindow(page, totalPages).map((p, i) => p === null
                                ? <span key={`gap-${i}`} className="ow-pager__gap">…</span>
                                : <button key={p} className={`btn btn-sm ${p === page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setPage(p)}>{p}</button>)}
                            <button className="btn btn-sm btn-secondary" disabled={page >= totalPages} onClick={() => setPage(page + 1)} aria-label="Next page">
                                <i className="fas fa-chevron-right" />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <Modal show={showUpload} onHide={closeUpload} centered size={result ? 'lg' : undefined}>
                {result ? (
                    <>
                        <Modal.Header closeButton>
                            <Modal.Title>Upload result</Modal.Title>
                        </Modal.Header>
                        <Modal.Body>
                            <div className="ow-move-result">
                                <p className="sc-result__message">{result.message}</p>
                                <div className="ow-move-result__stats sc-result__stats">
                                    <div className="is-success"><b>{result.inserted ?? 0}</b><span>added</span></div>
                                    <div><b>{result.updated ?? 0}</b><span>updated</span></div>
                                    <div><b>{result.unchanged ?? 0}</b><span>unchanged</span></div>
                                    <div className={skippedCount ? 'is-warning' : ''}><b>{skippedCount}</b><span>skipped</span></div>
                                    <div className="is-success"><b>{result.devices_matched ?? 0}</b><span>meters updated</span></div>
                                </div>

                                {skippedCount ? (
                                    <>
                                        <h6>Skipped rows <span className="ow-muted">· fix these in the file and upload it again</span></h6>
                                        <ul className="ow-move-result__list sc-result__list">
                                            {skipped.map((s, i) => (
                                                <li key={`${s.row}-${i}`}><code>Row {s.row}</code><span>{s.reason}</span></li>
                                            ))}
                                        </ul>
                                        {skippedCount > skipped.length ? <p className="ow-muted">and {skippedCount - skipped.length} more not listed by the server.</p> : null}
                                    </>
                                ) : null}

                                {result.devices_updated?.length ? (
                                    <details>
                                        <summary>Meters that got a SIM number ({result.devices_updated.length})</summary>
                                        <ul className="ow-move-result__list sc-result__list">
                                            {result.devices_updated.map((d) => (
                                                <li key={d.imei}><code>{d.imei}</code><span>{d.phone} · ICCID {d.iccid}</span></li>
                                            ))}
                                        </ul>
                                    </details>
                                ) : null}
                            </div>
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="secondary" onClick={openUpload}>Upload another file</Button>
                            <Button variant="primary" onClick={closeUpload}>Done</Button>
                        </Modal.Footer>
                    </>
                ) : (
                    <Form onSubmit={handleUpload}>
                        <Modal.Header closeButton={!isUploading}>
                            <Modal.Title>Upload SIM line list</Modal.Title>
                        </Modal.Header>
                        <Modal.Body>
                            <Form.Group className="mb-3" controlId="simcard-file">
                                <Form.Label>Excel file (.xlsx, up to {MAX_FILE_MB} MB)</Form.Label>
                                <Form.Control type="file" required disabled={isUploading}
                                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                    isInvalid={!!fileError}
                                    onChange={(e) => pickFile(e.target.files?.[0] || null)} />
                                <Form.Control.Feedback type="invalid">{fileError}</Form.Control.Feedback>
                                <Form.Text muted>
                                    The network's export, with a header row containing <b>publicIdentifier</b> (phone number) and <b>simNumber</b> (ICCID).
                                    businessType, name, billingAccount and status are saved too. New SIMs are added and known ones updated; nothing is deleted,
                                    so uploading the same file again is safe.
                                </Form.Text>
                            </Form.Group>
                            <Form.Check
                                type="checkbox"
                                id="simcard-apply"
                                disabled={isUploading}
                                label="Also save each phone number on the meter that has that SIM"
                                checked={applyToDevices}
                                onChange={(e) => setApplyToDevices(e.target.checked)}
                            />
                            {uploadError ? <div className="alert alert-danger mt-3 mb-0">{uploadError}</div> : null}
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="secondary" onClick={closeUpload} disabled={isUploading}>Cancel</Button>
                            <Button variant="primary" type="submit" disabled={!file || isUploading}>
                                {isUploading ? <><i className="fas fa-spinner fa-spin" /> Uploading…</> : <><i className="fas fa-file-upload" /> Upload</>}
                            </Button>
                        </Modal.Footer>
                    </Form>
                )}
            </Modal>
        </div>
    );
};

export default SimCards;

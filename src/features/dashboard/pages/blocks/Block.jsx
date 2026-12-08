import "../devices/device.css";
import "./blockList.css";
import { useEffect, useMemo, useRef, useState } from 'react';
import {useGetBlocksQuery, useCreateBlockMutation, useEditBlockMutation, useDeleteBlockMutation, useBulkDeleteBlocksMutation} from './blockApiSlice';
import {useGetMerchantsQuery} from '../merchants/merchantApiSlice';
import { Modal, Button, Form, Dropdown } from 'react-bootstrap';
import Swal from 'sweetalert2';
import ProgressSpinner from '../../../../components/ProgressSpinner';
import { useNavigate } from 'react-router-dom';
import { Kpi, SOURCE_COLORS, powerMixFromBlock } from '../devices/detailUi';

const PAGE_SIZE = 25;

const parseData = (v) => {
    if (typeof v !== 'string') return v || {};
    try { return JSON.parse(v) || {}; } catch { return {}; }
};

// device_count from /block/read; null if the backend doesn't send it.
const deviceCount = (block)=>{
    const n = Number(block?.device_count);
    return block?.device_count === undefined || block?.device_count === null || Number.isNaN(n) ? null : n;
};

// What the block's energy-source monitor last saw: 1 grid, 2 generator, 0 no supply.
// No source at all means the block has no monitor and runs on grid.
const SOURCE_LABELS = { 0: 'No supply', 1: 'Grid', 2: 'Generator', 3: 'Solar', 4: 'Battery' };
const supplyOf = (block)=>{
    const data = parseData(block?.data);
    const mix = powerMixFromBlock(block, data);
    const hasSource = data?.source !== undefined && data?.source !== null && data?.source !== '';
    const label = hasSource ? (SOURCE_LABELS[Number(data.source)] || 'Unknown') : 'Grid';
    return { label, monitored: !!mix?.monitored, mix };
};

const pageWindow = (page, totalPages) => {
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) pages.push(p);
        else if (pages[pages.length - 1] !== null) pages.push(null);
    }
    return pages;
};

const escapeHtml = (v)=>String(v ?? '').replace(/[&<>"']/g, (c)=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

// Small stacked bar with the block's live supply mix.
const MiniMix = ({ supply })=>{
    const { mix, label, monitored } = supply;
    const parts = (mix?.items || []).filter(([, v])=>v > 0);
    const title = parts.length ? parts.map(([k, v])=>`${k} ${Math.round(v)}%`).join(' · ') : label;
    return (
        <div className="bl-mix" title={monitored ? title : `${title} (no monitor)`}>
            <div className="bl-mix__label">
                <span className="dd-legend__dot" style={{ background: SOURCE_COLORS[label] || 'var(--ow-text-subtle)' }} />
                {label}
                {!monitored && <span className="bl-mix__tag">no monitor</span>}
            </div>
            {monitored && parts.length > 1 && (
                <div className="bl-mix__bar">
                    {parts.map(([k, v])=><span key={k} style={{ width: `${(v / mix.total) * 100}%`, background: SOURCE_COLORS[k] }} />)}
                </div>
            )}
        </div>
    );
};

const EMPTY_FORM = { name: '', address: '', longitude: '', latitude: '', capacity: '', merchant: '' };

const Block = ()=>{
    const navigate = useNavigate();
    const {data: blocks, isLoading: isBlockLoading, isFetching: isBlockFetching, isError: isBlockError, refetch: refetchBlock} = useGetBlocksQuery();
    const {data: merchantsData} = useGetMerchantsQuery();
    const [createBlock] = useCreateBlockMutation();
    const [editBlock] = useEditBlockMutation();
    const [deleteBlock] = useDeleteBlockMutation();
    const [bulkDeleteBlocks,{isLoading: isBulkDeleting}] = useBulkDeleteBlocksMutation();

    const [showSpinner,setShowSpinner] = useState(false);
    const [formMode,setFormMode] = useState(null); // null | 'add' | 'edit'
    const [currentBlock,setCurrentBlock] = useState(null);
    const [form,setForm] = useState(EMPTY_FORM);

    const [search,setSearch] = useState("");
    const [merchantFilter,setMerchantFilter] = useState("");
    const [supplyFilter,setSupplyFilter] = useState("");
    const [meterFilter,setMeterFilter] = useState("");
    const [sort,setSort] = useState("name");
    const [page,setPage] = useState(1);
    const [selectedIds,setSelectedIds] = useState([]);
    const selectAllRef = useRef(null);

    const merchants = useMemo(()=>(Array.isArray(merchantsData?.data) ? merchantsData.data : []), [merchantsData]);
    const merchantName = (b)=>b?.merchant?.name || merchants.find((m)=>String(m.id) === String(b?.merchant_id))?.name || '';

    const allBlocks = useMemo(()=>(Array.isArray(blocks?.data) ? blocks.data : []).map((b)=>({
        ...b,
        _count: deviceCount(b),
        _supply: supplyOf(b),
    })), [blocks]);

    const filtered = useMemo(()=>{
        const q = search.trim().toLowerCase();
        const rows = allBlocks.filter((b)=>{
            if (merchantFilter && String(b.merchant_id) !== merchantFilter) return false;
            if (supplyFilter === 'monitored' && !b._supply.monitored) return false;
            if (supplyFilter === 'unmonitored' && b._supply.monitored) return false;
            if (supplyFilter && !['monitored', 'unmonitored'].includes(supplyFilter) && b._supply.label !== supplyFilter) return false;
            if (meterFilter === 'empty' && b._count !== 0) return false;
            if (meterFilter === 'with' && !(b._count > 0)) return false;
            if (!q) return true;
            return [b.name, b.reference, b.address, merchantName(b)].some((v)=>String(v || '').toLowerCase().includes(q));
        });
        const byName = (a, b)=>String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base', numeric: true });
        if (sort === 'meters') rows.sort((a, b)=>(b._count ?? -1) - (a._count ?? -1) || byName(a, b));
        else if (sort === 'newest') rows.sort((a, b)=>(Number(b.id) || 0) - (Number(a.id) || 0));
        else rows.sort(byName);
        return rows;
    }, [allBlocks, search, merchantFilter, supplyFilter, meterFilter, sort, merchants]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(()=>{ setPage(1); }, [search, merchantFilter, supplyFilter, meterFilter, sort]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const hasFilters = !!(search || merchantFilter || supplyFilter || meterFilter);
    const clearFilters = ()=>{ setSearch(''); setMerchantFilter(''); setSupplyFilter(''); setMeterFilter(''); };

    /* ---------- summary ---------- */

    const stats = useMemo(()=>{
        const counts = allBlocks.map((b)=>b._count);
        return {
            blocks: allBlocks.length,
            meters: counts.some((c)=>c === null) ? null : counts.reduce((a, b)=>a + b, 0),
            empty: counts.filter((c)=>c === 0).length,
            monitored: allBlocks.filter((b)=>b._supply.monitored).length,
            onGenerator: allBlocks.filter((b)=>b._supply.label === 'Generator').length,
            merchants: new Set(allBlocks.map((b)=>b.merchant_id).filter((x)=>x !== undefined && x !== null)).size,
        };
    }, [allBlocks]);

    /* ---------- selection (only empty blocks can be deleted) ---------- */

    const selectableRows = useMemo(()=>filtered.filter((x)=>x._count === 0), [filtered]);
    const selectedVisible = selectableRows.filter((x)=>selectedIds.includes(x.id)).length;
    const allSelectableChecked = selectableRows.length > 0 && selectedVisible === selectableRows.length;

    useEffect(()=>{
        if (selectAllRef.current) selectAllRef.current.indeterminate = selectedVisible > 0 && !allSelectableChecked;
    },[selectedVisible, allSelectableChecked]);

    // Drop selections that are no longer shown or no longer empty (after a search or a reload).
    useEffect(()=>{
        const allowed = new Set(selectableRows.map((x)=>x.id));
        setSelectedIds((prev)=>{
            const next = prev.filter((id)=>allowed.has(id));
            return next.length === prev.length ? prev : next;
        });
    },[selectableRows]);

    const toggleSelect = (id)=>setSelectedIds((prev)=>prev.includes(id) ? prev.filter((x)=>x !== id) : [...prev, id]);
    const toggleSelectAll = ()=>{
        const visible = selectableRows.map((x)=>x.id);
        if (allSelectableChecked) setSelectedIds((prev)=>prev.filter((id)=>!visible.includes(id)));
        else setSelectedIds((prev)=>Array.from(new Set([...prev, ...visible])));
    };

    /* ---------- add / edit ---------- */

    const openAdd = ()=>{
        setCurrentBlock(null);
        setForm({ ...EMPTY_FORM, merchant: merchantFilter || '' });
        setFormMode('add');
    };
    const openEdit = (b)=>{
        setCurrentBlock(b);
        setForm({
            name: b?.name ?? '', address: b?.address ?? '', longitude: b?.longitude ?? '',
            latitude: b?.latitude ?? '', capacity: b?.capacity ?? '', merchant: b?.merchant_id ?? '',
        });
        setFormMode('edit');
    };
    const setField = (key)=>(e)=>setForm((f)=>({ ...f, [key]: e.target.value }));

    const handleSubmit = async (e)=>{
        e.preventDefault();
        const mode = formMode;
        try{
            setFormMode(null);
            setShowSpinner(true);
            const resp = mode === 'edit'
                ? await editBlock({ ...form, id: currentBlock.id, reference: currentBlock.reference }).unwrap()
                : await createBlock({ ...form }).unwrap();
            setShowSpinner(false);
            if(resp?.success == true){ // eslint-disable-line eqeqeq
                Swal.fire({title: mode === 'edit' ? "Block updated" : "Block added", text:resp.message,icon:"success",timer:2000});
                refetchBlock();
            } else {
                setFormMode(mode);
                Swal.fire({title: "Error", text:resp?.message,icon:"warning",timer:2500});
            }
        }
        catch(err){
           setShowSpinner(false);
           setFormMode(mode);
           Swal.fire({title: "Error", text:err?.data?.message || 'Please try again.',icon:"warning",timer:2500});
        }
    };

    /* ---------- delete ---------- */

    const handleDeleteItem = async(data)=>{
        const result = await Swal.fire({
            title: `Delete ${data.name}?`,
            text: "This can't be undone.",
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Delete',
            cancelButtonText: 'Cancel',
            confirmButtonColor: '#dc2626',
            reverseButtons: true,
        });
        if(!result.isConfirmed) return;
        try{
            setShowSpinner(true);
            const resp = await deleteBlock({ id: data.id, reference: data.reference }).unwrap();
            setShowSpinner(false);
            if(resp?.success == true){ // eslint-disable-line eqeqeq
                Swal.fire({title: "Block deleted", text:resp.message,icon:"success",timer:2000});
                refetchBlock();
            } else {
                Swal.fire({title: "Error", text:resp?.message,icon:"warning",timer:2500});
            }
        }
        catch(err){
            setShowSpinner(false);
            Swal.fire({title: "Error", text:err?.data?.message,icon:"error",timer:2500});
        }
    };

    const handleBulkDelete = async ()=>{
        const ids = [...selectedIds];
        if (!ids.length) return;
        const names = allBlocks.filter((x)=>ids.includes(x.id)).map((x)=>x.name);
        const preview = names.slice(0, 8).map((n)=>`<li>${escapeHtml(n)}</li>`).join('')
            + (names.length > 8 ? `<li>…and ${names.length - 8} more</li>` : '');
        const confirm = await Swal.fire({
            title: `Delete ${ids.length} block${ids.length > 1 ? 's' : ''}?`,
            html: `<ul class="ow-swal-list">${preview}</ul><p>This can't be undone.</p>`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Delete',
            cancelButtonText: 'Cancel',
            confirmButtonColor: '#dc2626',
            reverseButtons: true,
        });
        if (!confirm.isConfirmed) return;

        try {
            const resp = await bulkDeleteBlocks({ ids }).unwrap();
            if (resp?.success === false) throw Object.assign(new Error(resp.message), { data: resp });
            const { deleted = [], skipped = [], not_found = [] } = resp?.data || {};
            setSelectedIds((prev)=>prev.filter((id)=>!deleted.includes(id)));
            refetchBlock();

            const parts = [];
            if (skipped.length) {
                parts.push(`<p><b>Not deleted, still have devices:</b></p><ul class="ow-swal-list">${
                    skipped.map((b)=>`<li>${escapeHtml(b.name || b.reference || b.id)}: ${b.device_count} device${b.device_count === 1 ? '' : 's'}</li>`).join('')
                }</ul>`);
            }
            if (not_found.length) {
                parts.push(`<p><b>Not found:</b> ${not_found.map(escapeHtml).join(', ')}</p>`);
            }
            Swal.fire({
                title: deleted.length ? `${deleted.length} block${deleted.length > 1 ? 's' : ''} deleted` : 'No blocks deleted',
                html: parts.join('') || escapeHtml(resp?.message || ''),
                icon: deleted.length && !skipped.length && !not_found.length ? 'success' : (deleted.length ? 'info' : 'warning'),
                timer: parts.length ? undefined : 2500,
            });
        } catch (err) {
            const m = err?.data?.message;
            Swal.fire({
                title: 'Could not delete blocks',
                text: err?.status === 403
                    ? 'Your session has expired. Please sign in again.'
                    : (typeof m === 'string' && m) || 'Nothing was deleted. Please try again.',
                icon: 'error',
            });
        }
    };

    const openDetail = (b)=>navigate('/dashboard/block_detail/' + encodeURIComponent(b.reference));

    /* ---------- render ---------- */

    return (
        <>
           <ProgressSpinner show={showSpinner} />
           <div className="container-fluid ow-fill bl">
                <div className="dd-kpis bl-kpis">
                    <Kpi icon="fas fa-building" tone="blue" label="Blocks" value={isBlockLoading ? '—' : stats.blocks.toLocaleString()}
                        hint={stats.merchants ? `Across ${stats.merchants} merchant${stats.merchants === 1 ? '' : 's'}` : 'All merchants'} />
                    <Kpi icon="fas fa-tachometer-alt" tone="green" label="Meters" value={stats.meters === null || isBlockLoading ? '—' : stats.meters.toLocaleString()}
                        hint={stats.blocks && stats.meters !== null ? `${(stats.meters / stats.blocks).toFixed(1)} per block on average` : 'In all blocks'} />
                    <Kpi icon="fas fa-broadcast-tower" tone="violet" label="With power monitor" value={isBlockLoading ? '—' : stats.monitored.toLocaleString()}
                        hint={stats.onGenerator ? `${stats.onGenerator} on generator now` : 'Live supply mix available'} />
                    <Kpi icon="far fa-folder-open" tone="amber" label="Empty blocks" value={isBlockLoading ? '—' : stats.empty.toLocaleString()}
                        hint="No meters, can be deleted" />
                </div>

                <div className="card">
                    <div className="card-header bl-head">
                        <div className="bl-head__title">
                            <h1 className="card-title">Blocks</h1>
                            <span className="bl-head__count">
                                {hasFilters ? `${filtered.length} of ${allBlocks.length}` : allBlocks.length}
                            </span>
                        </div>
                        <div className="bl-head__actions">
                            <button className="btn btn-secondary" onClick={refetchBlock} disabled={isBlockFetching} title="Refresh">
                                <i className={`fas fa-sync-alt ${isBlockFetching ? 'fa-spin' : ''}`} />
                            </button>
                            <button className="btn btn-primary" onClick={openAdd}>
                                <i className="fa fa-plus" /> Add block
                            </button>
                        </div>

                        <div className="bl-filters">
                            <div className="bl-search">
                                <i className="fas fa-search" />
                                <input className="form-control" type="search" placeholder="Search name, reference, address or merchant"
                                    value={search} onChange={(e)=>setSearch(e.target.value)} />
                            </div>
                            <select className="form-control" value={merchantFilter} onChange={(e)=>setMerchantFilter(e.target.value)} aria-label="Merchant">
                                <option value="">All merchants</option>
                                {merchants.map((m)=><option key={m.id} value={String(m.id)}>{m.name}</option>)}
                            </select>
                            <select className="form-control" value={supplyFilter} onChange={(e)=>setSupplyFilter(e.target.value)} aria-label="Supply">
                                <option value="">Any supply</option>
                                <option value="Grid">On grid now</option>
                                <option value="Generator">On generator now</option>
                                <option value="No supply">No supply</option>
                                <option value="monitored">With power monitor</option>
                                <option value="unmonitored">Without power monitor</option>
                            </select>
                            <select className="form-control" value={meterFilter} onChange={(e)=>setMeterFilter(e.target.value)} aria-label="Meters">
                                <option value="">Any meters</option>
                                <option value="with">Has meters</option>
                                <option value="empty">Empty</option>
                            </select>
                            <select className="form-control" value={sort} onChange={(e)=>setSort(e.target.value)} aria-label="Sort">
                                <option value="name">Sort: Name</option>
                                <option value="meters">Sort: Most meters</option>
                                <option value="newest">Sort: Newest</option>
                            </select>
                            {hasFilters && <button className="btn btn-link btn-sm" onClick={clearFilters}>Clear</button>}
                        </div>

                        {selectedIds.length > 0 && (
                            <div className="ow-bulkbar">
                                <span className="ow-bulkbar__count">
                                    <b>{selectedIds.length}</b> empty block{selectedIds.length > 1 ? 's' : ''} selected
                                </span>
                                <button className="btn btn-sm btn-link" onClick={()=>setSelectedIds([])}>Clear</button>
                                <button className="btn btn-sm btn-danger" onClick={handleBulkDelete} disabled={isBulkDeleting}>
                                    <i className={`fas ${isBulkDeleting ? 'fa-spinner fa-spin' : 'fa-trash'}`} /> Delete selected
                                </button>
                            </div>
                        )}
                    </div>

                    <div className={`card-body table-container ${isBlockFetching && !isBlockLoading ? 'is-refreshing' : ''}`}>
                        <table className="table bl-table">
                            <thead>
                                <tr>
                                    <th className="ow-check-cell">
                                        <input
                                            type="checkbox"
                                            className="ow-check"
                                            ref={selectAllRef}
                                            checked={allSelectableChecked}
                                            disabled={!selectableRows.length}
                                            onChange={toggleSelectAll}
                                            aria-label="Select all empty blocks"
                                            title={selectableRows.length ? "Select all empty blocks" : "No empty blocks to select"}
                                        />
                                    </th>
                                    <th>Block</th>
                                    <th>Merchant</th>
                                    <th>Supply now</th>
                                    <th className="text-end">Meters</th>
                                    <th>Capacity</th>
                                    <th>Address</th>
                                    <th aria-label="Actions" />
                                </tr>
                            </thead>
                            <tbody>
                                {isBlockLoading ? (
                                    [0, 1, 2, 3, 4].map((i)=>(
                                        <tr key={i} className="bl-skel"><td colSpan={8}><span /></td></tr>
                                    ))
                                ) : isBlockError ? (
                                    <tr><td colSpan={8} className="ow-table-empty">Could not load blocks. <button className="btn btn-link p-0" onClick={refetchBlock}>Try again</button></td></tr>
                                ) : !pageRows.length ? (
                                    <tr><td colSpan={8} className="ow-table-empty">
                                        {hasFilters
                                            ? <>No blocks match these filters. <button className="btn btn-link p-0" onClick={clearFilters}>Clear filters</button></>
                                            : <>No blocks yet. <button className="btn btn-link p-0" onClick={openAdd}>Add the first one</button></>}
                                    </td></tr>
                                ) : pageRows.map((x)=>{
                                    const count = x._count;
                                    const selectable = count === 0;
                                    const checked = selectedIds.includes(x.id);
                                    return (
                                        <tr key={x.id ?? x.reference} className={`bl-row ${checked ? 'is-selected' : ''}`} onClick={()=>openDetail(x)}>
                                            <td className="ow-check-cell" onClick={(e)=>e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    className="ow-check"
                                                    checked={checked}
                                                    disabled={!selectable}
                                                    onChange={()=>toggleSelect(x.id)}
                                                    aria-label={`Select ${x.name}`}
                                                    title={selectable ? `Select ${x.name}` : `${x.name} has ${count ?? 'some'} meter${count === 1 ? '' : 's'}; move them before deleting the block`}
                                                />
                                            </td>
                                            <td>
                                                <div className="bl-name">
                                                    <span className="bl-name__icon"><i className="fas fa-building" /></span>
                                                    <div>
                                                        <div className="bl-name__title">{x.name || 'Unnamed block'}</div>
                                                        <div className="bl-name__ref ow-mono">{x.reference}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="bl-merchant">{merchantName(x) || <span className="ow-muted">—</span>}</td>
                                            <td><MiniMix supply={x._supply} /></td>
                                            <td className="text-end">
                                                {count === null
                                                    ? <span className="ow-muted">—</span>
                                                    : <span className={`bl-count ${count > 0 ? '' : 'is-empty'}`}>{count.toLocaleString()}</span>}
                                            </td>
                                            <td>{x.capacity ? <>{x.capacity} <span className="ow-muted">kW</span></> : <span className="ow-muted">—</span>}</td>
                                            <td className="bl-address" title={x.address || ''}>{x.address || <span className="ow-muted">—</span>}</td>
                                            <td className="text-end" onClick={(e)=>e.stopPropagation()}>
                                                <Dropdown align="end">
                                                    <Dropdown.Toggle variant="default" id={`block-actions-${x.id}`} aria-label={`Actions for ${x.name}`}>
                                                        <i>...</i>
                                                    </Dropdown.Toggle>
                                                    <Dropdown.Menu>
                                                        <Dropdown.Item onClick={()=>openDetail(x)}>
                                                            <i className="fas fa-eye mr-2"></i> View details
                                                        </Dropdown.Item>
                                                        <Dropdown.Item onClick={()=>openEdit(x)}>
                                                            <i className="fas fa-pen mr-2"></i> Edit
                                                        </Dropdown.Item>
                                                        <Dropdown.Divider />
                                                        <Dropdown.Item className="text-danger" onClick={()=>handleDeleteItem(x)}>
                                                            <i className="fas fa-trash mr-2"></i> Delete
                                                        </Dropdown.Item>
                                                    </Dropdown.Menu>
                                                </Dropdown>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="card-footer ow-pager">
                        <div className="ow-pager__info">
                            {filtered.length
                                ? <>Showing <b>{(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)}</b> of <b>{filtered.length}</b> block{filtered.length === 1 ? '' : 's'}</>
                                : (isBlockLoading ? 'Loading…' : 'No blocks')}
                            <span className="bl-hint"> · Only empty blocks can be selected for deletion</span>
                        </div>
                        {totalPages > 1 && (
                            <div className="ow-pager__controls">
                                <button className="btn btn-sm btn-secondary" disabled={currentPage <= 1} onClick={()=>setPage(currentPage - 1)} aria-label="Previous page">
                                    <i className="fas fa-chevron-left" />
                                </button>
                                {pageWindow(currentPage, totalPages).map((p, i)=>p === null
                                    ? <span key={`gap-${i}`} className="ow-pager__gap">…</span>
                                    : <button key={p} className={`btn btn-sm ${p === currentPage ? 'btn-primary' : 'btn-secondary'}`} onClick={()=>setPage(p)}>{p}</button>)}
                                <button className="btn btn-sm btn-secondary" disabled={currentPage >= totalPages} onClick={()=>setPage(currentPage + 1)} aria-label="Next page">
                                    <i className="fas fa-chevron-right" />
                                </button>
                            </div>
                        )}
                    </div>
                </div>
           </div>

           <Modal show={!!formMode} onHide={()=>setFormMode(null)} centered>
                <Form onSubmit={handleSubmit}>
                    <Modal.Header closeButton>
                        <Modal.Title>{formMode === 'edit' ? `Edit ${currentBlock?.name || 'block'}` : 'Add block'}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form.Group className="mb-3">
                            <Form.Label>Name</Form.Label>
                            <Form.Control type="text" value={form.name} onChange={setField('name')} placeholder="e.g. Sunrise Estate Block A" required autoFocus />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>Merchant</Form.Label>
                            <Form.Select value={form.merchant} className="form-control" onChange={setField('merchant')} required>
                                <option value="">Select a merchant</option>
                                {merchants.map((m)=><option key={m.id} value={m.id}>{m.name}</option>)}
                            </Form.Select>
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>Capacity (kW)</Form.Label>
                            <Form.Control type="text" inputMode="decimal" value={form.capacity} onChange={setField('capacity')} required />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>Address</Form.Label>
                            <Form.Control type="text" value={form.address} onChange={setField('address')} required />
                        </Form.Group>
                        <div className="bl-form-row">
                            <Form.Group className="mb-3">
                                <Form.Label>Latitude</Form.Label>
                                <Form.Control type="text" inputMode="decimal" value={form.latitude} onChange={setField('latitude')} placeholder="6.4474" required />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label>Longitude</Form.Label>
                                <Form.Control type="text" inputMode="decimal" value={form.longitude} onChange={setField('longitude')} placeholder="3.4553" required />
                            </Form.Group>
                        </div>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="secondary" onClick={()=>setFormMode(null)}>Cancel</Button>
                        <Button variant="primary" type="submit">{formMode === 'edit' ? 'Save changes' : 'Add block'}</Button>
                    </Modal.Footer>
                </Form>
           </Modal>
        </>
    );
};

export default Block;

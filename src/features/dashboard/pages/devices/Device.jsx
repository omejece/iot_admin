import "../blocks/blockList.css";
import "./deviceList.css";
import { useEffect, useMemo, useRef, useState } from 'react';
import {useGetDevicePageQuery, useCreateDeviceMutation, useEditDeviceMutation, useDeleteDeviceMutation} from './deviceApiSlice';
import {useGetDeviceTypesQuery} from './deviceTypeApiSlice';
import {useGetMerchantsQuery} from '../merchants/merchantApiSlice';
import { useSelector } from 'react-redux';
import { Modal, Button, Form,Dropdown } from 'react-bootstrap';
import Swal from 'sweetalert2';
import ProgressSpinner from '../../../../components/ProgressSpinner';
import { useNavigate } from 'react-router-dom';
import { useMeterPower } from './useMeterPower';
import MoveToBlockModal from './MoveToBlockModal';
import { getLastOnline, isOnlineAt, timeAgo, formatDateTime, getSimPhone } from './meterTime';

const PAGE_SIZES = [10, 20, 50, 100, 200];

// Page numbers to show: first, last, and two either side of the current page, with gaps as null.
const pageWindow = (page, totalPages) => {
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) pages.push(p);
        else if (pages[pages.length - 1] !== null) pages.push(null);
    }
    return pages;
};

const parseData = (v) => {
    if (typeof v !== 'string') return v || {};
    try { return JSON.parse(v) || {}; } catch { return {}; }
};

const Device = (props)=>{

    const navigate = useNavigate();
    const deviceTypes = useSelector((state)=>state.device.deviceTypes);
    const blocks = useSelector((state)=>state.block.blocks);

    // list state: search text (debounced), filters and page
    const [searchText,setSearchText] = useState("");
    const [q,setQ] = useState("");
    const [filterByMerchant,setFilterByMerchant] = useState("");
    const [filterByBlock,setFilterByBlock] = useState("");
    const [filterByType,setFilterByType] = useState("");
    const [page,setPage] = useState(1);
    const [limit,setLimit] = useState(20);

    const {
        data: devices,
        isLoading: isDeviceLoading,
        isFetching: isDeviceFetching,
        isError: isDeviceError,
        refetch: refetchDevice
    } = useGetDevicePageQuery({
        q,
        page,
        limit,
        merchant_id: filterByMerchant,
        block_id: filterByBlock,
        device_type: filterByType
    });
    const {data: deviceTypesData} = useGetDeviceTypesQuery();
    const {data: merchantsData} = useGetMerchantsQuery();
    const [createDevice] = useCreateDeviceMutation();
    const [editDevice] = useEditDeviceMutation();
    const [deleteDevice] = useDeleteDeviceMutation();

    // ---- selection (kept across pages and searches) + move to block ----
    // selected: { [imei]: { imei, merchant_id, block_id } }
    const [selected,setSelected] = useState({});
    const [moveModal,setMoveModal] = useState({ show: false, imeis: [], merchantId: null });
    const selectAllRef = useRef(null);
    const selectedList = Object.values(selected);
    const { setEnabled, busy: togglingEnabled } = useMeterPower();

    // Enable / disable a meter (its admin state), then reload the current page.
    const handleSetEnabled = async (device, enable)=>{
        if (await setEnabled(device.imei, enable)) refetchDevice();
    };
    const [, setCurrentDevice] = useState(null);
    const [showSpinner,setShowSpinner] = useState(false);

    const [imei,setImei] = useState("");
    const [deviceType,setDeviceType] = useState("");
    const [blockReference,setBlockReference] = useState("");
    const [merchant,setMerchant] = useState("");

    // Wait for a pause in typing before searching; a new search starts at page 1.
    useEffect(()=>{
        const timer = setTimeout(()=>{
            const next = searchText.trim();
            if (next !== q) {
                setQ(next);
                setPage(1);
            }
        }, 300);
        return ()=>clearTimeout(timer);
    },[searchText, q]);

    const allDevice = useMemo(()=>(Array.isArray(devices?.data) ? devices.data : []),[devices]);
    const pagination = devices?.pagination || {
        page,
        limit,
        total: allDevice.length,
        total_pages: 1,
        has_next: false,
        has_prev: page > 1
    };
    const totalPages = Math.max(1, Number(pagination.total_pages) || 1);
    const firstRow = pagination.total ? (pagination.page - 1) * pagination.limit + 1 : 0;
    const lastRow = pagination.total ? firstRow + allDevice.length - 1 : 0;

    // If the current page is past the end (e.g. after deletes), go to the last page.
    useEffect(()=>{
        if (devices?.pagination && page > 1 && page > totalPages) {
            setPage(totalPages);
        }
    },[devices, page, totalPages]);

    const typeOptions = deviceTypesData?.data?.length
        ? deviceTypesData.data.map((x)=>({ id: x.id, name: x.name }))
        : Object.entries(deviceTypes || {}).map(([id, name])=>({ id, name }));

    const filterBlocks = filterByMerchant
        ? (blocks || []).filter((x)=>String(x.merchant_id) === String(filterByMerchant))
        : (blocks || []);

    const handleFilterChange = (setter)=>(e)=>{
        setter(e.target.value);
        setPage(1);
    };

    const handleMerchantFilter = (e)=>{
        setFilterByMerchant(e.target.value);
        setFilterByBlock("");
        setPage(1);
    };

    const clearFilters = ()=>{
        setSearchText("");
        setQ("");
        setFilterByMerchant("");
        setFilterByBlock("");
        setFilterByType("");
        setPage(1);
    };

    const hasFilters = searchText || filterByMerchant || filterByBlock || filterByType;

    const blockName = (id)=>(blocks || []).find((b)=>String(b.id) === String(id))?.name;

    const pageSelectedCount = allDevice.filter((x)=>selected[x.imei]).length;
    const pageAllSelected = allDevice.length > 0 && pageSelectedCount === allDevice.length;

    useEffect(()=>{
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = pageSelectedCount > 0 && !pageAllSelected;
        }
    },[pageSelectedCount, pageAllSelected]);

    const toggleSelect = (device)=>{
        setSelected((prev)=>{
            const next = { ...prev };
            if (next[device.imei]) delete next[device.imei];
            else next[device.imei] = { imei: device.imei, merchant_id: device.merchant_id, block_id: device.block_id };
            return next;
        });
    };

    const toggleSelectPage = ()=>{
        setSelected((prev)=>{
            const next = { ...prev };
            if (pageAllSelected) {
                allDevice.forEach((x)=>{ delete next[x.imei]; });
            } else {
                allDevice.forEach((x)=>{ next[x.imei] = { imei: x.imei, merchant_id: x.merchant_id, block_id: x.block_id }; });
            }
            return next;
        });
    };

    const clearSelection = ()=>setSelected({});

    // Open the move form with the ticked meters, or empty for pasting IMEIs.
    const openMoveModal = (imeis)=>{
        let merchantId = null;
        if (imeis.length) {
            // All ticked meters belong to one merchant: only offer that merchant's blocks.
            const merchantIds = new Set(imeis.map((imei)=>String(selected[imei]?.merchant_id ?? '')));
            const only = [...merchantIds][0];
            if (merchantIds.size === 1 && only) merchantId = only;
        }
        setMoveModal({ show: true, imeis, merchantId });
    };

    const handleMoved = (data)=>{
        const moved = new Set((data?.moved || []).map((m)=>String(m.imei)));
        setSelected((prev)=>{
            const next = { ...prev };
            Object.keys(next).forEach((imei)=>{ if (moved.has(String(imei))) delete next[imei]; });
            return next;
        });
        refetchDevice();
    };


    // ---- add / edit (one form) ----
    const merchants = Array.isArray(merchantsData?.data) ? merchantsData.data : [];
    const merchantName = (id)=>merchants.find((m)=>String(m.id) === String(id))?.name;
    const [formMode,setFormMode] = useState(null); // null | 'add' | 'edit'
    const formBlocks = useMemo(
        ()=>(merchant ? (blocks || []).filter((x)=>String(x.merchant_id) === String(merchant)) : []),
        [blocks, merchant]
    );

    const openAdd = ()=>{
        setCurrentDevice(null);
        setImei("");
        setDeviceType(filterByType || "");
        setMerchant(filterByMerchant || "");
        const presetBlock = filterByBlock ? (blocks || []).find((b)=>String(b.id) === String(filterByBlock)) : null;
        setBlockReference(presetBlock?.reference || "");
        setFormMode('add');
    };

    const openEdit = (data)=>{
        setCurrentDevice(data);
        setImei(data?.imei ?? "");
        setDeviceType(data?.device_type ?? "");
        setMerchant(data?.merchant_id ?? "");
        setBlockReference((blocks || []).find((x)=>String(x.id) === String(data.block_id))?.reference || "");
        setFormMode('edit');
    };

    const handleChangeMerchant = (value)=>{
        setMerchant(value);
        setBlockReference("");
    };

    const handleSubmit = async (e)=>{
        e.preventDefault();
        const mode = formMode;
        try{
            setFormMode(null);
            setShowSpinner(true);
            const body = { imei, device_type: deviceType, block_reference: blockReference, merchant };
            const resp = mode === 'edit' ? await editDevice(body).unwrap() : await createDevice(body).unwrap();
            setShowSpinner(false);
            if(resp?.success == true){ // eslint-disable-line eqeqeq
                Swal.fire({title: mode === 'edit' ? "Device updated" : "Device added", text:resp.message,icon:"success",timer:2000});
                refetchDevice();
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

    const handleDeleteItem = async(data)=>{
        const result = await Swal.fire({
            title: `Delete ${data.imei}?`,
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
            const resp = await deleteDevice({ imei: data.imei }).unwrap();
            setShowSpinner(false);
            if(resp?.success == true){ // eslint-disable-line eqeqeq
                Swal.fire({title: "Device deleted", text:resp.message,icon:"success",timer:2000});
                if (allDevice.length === 1 && page > 1) setPage(page - 1);
                else refetchDevice();
            } else {
                Swal.fire({title: "Error", text:resp?.message,icon:"warning",timer:2500});
            }
        }
        catch(err){
            setShowSpinner(false);
            Swal.fire({title: "Error", text:err?.data?.message,icon:"warning",timer:2500});
        }
    };

    const openDetail = (x)=>navigate('/dashboard/device_detail/' + x.imei);
    const typeName = (id)=>typeOptions.find((t)=>String(t.id) === String(id))?.name || deviceTypes?.[id] || (id ? `Type ${id}` : '—');
    const currentPage = pagination.page || page;

    return (
        <>
           <ProgressSpinner show={showSpinner} />
           <div className="container-fluid ow-fill bl">
                <div className="card">
                    <div className="card-header bl-head">
                        <div className="bl-head__title">
                            <h1 className="card-title">Devices</h1>
                            {pagination.total ? <span className="bl-head__count">{Number(pagination.total).toLocaleString()}</span> : null}
                        </div>
                        <div className="bl-head__actions">
                            <button className="btn btn-secondary" onClick={refetchDevice} disabled={isDeviceFetching} title="Refresh" aria-label="Refresh">
                                <i className={`fas fa-sync-alt ${isDeviceFetching ? 'fa-spin' : ''}`} />
                            </button>
                            <button className="btn btn-secondary" onClick={()=>openMoveModal([])}>
                                <i className="fas fa-exchange-alt" /> Move by IMEI
                            </button>
                            <button className="btn btn-primary" onClick={openAdd}>
                                <i className="fa fa-plus" /> Add device
                            </button>
                        </div>

                        <div className="bl-filters">
                            <div className="bl-search">
                                <i className="fas fa-search" />
                                <input className="form-control" type="search" placeholder="Search IMEI"
                                    value={searchText} onChange={(e)=>setSearchText(e.target.value)} />
                            </div>
                            <select className="form-control" value={filterByMerchant} onChange={handleMerchantFilter} aria-label="Merchant">
                                <option value="">All merchants</option>
                                {merchants.map((x)=><option key={x.id} value={x.id}>{x?.name}</option>)}
                            </select>
                            <select className="form-control" value={filterByBlock} onChange={handleFilterChange(setFilterByBlock)} aria-label="Block">
                                <option value="">All blocks</option>
                                {filterBlocks.map((x)=><option key={x.id} value={x.id}>{x?.name}</option>)}
                            </select>
                            <select className="form-control" value={filterByType} onChange={handleFilterChange(setFilterByType)} aria-label="Type">
                                <option value="">All types</option>
                                {typeOptions.map((x)=><option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                            {hasFilters && <button className="btn btn-link btn-sm" onClick={clearFilters}>Clear</button>}
                        </div>

                        {selectedList.length > 0 && (
                            <div className="ow-bulkbar">
                                <span className="ow-bulkbar__count">
                                    <b>{selectedList.length}</b> meter{selectedList.length > 1 ? 's' : ''} selected
                                    {selectedList.length > pageSelectedCount ? <span className="ow-muted"> ({selectedList.length - pageSelectedCount} on other pages)</span> : null}
                                </span>
                                <button className="btn btn-sm btn-link" onClick={clearSelection}>Clear</button>
                                <button className="btn btn-sm btn-primary" onClick={()=>openMoveModal(selectedList.map((x)=>x.imei))}>
                                    <i className="fas fa-exchange-alt" /> Move to block
                                </button>
                            </div>
                        )}
                    </div>

                    <div className={`card-body table-container ${isDeviceFetching && !isDeviceLoading ? 'is-refreshing' : ''}`}>
                        <table className="table bl-table">
                            <thead>
                                <tr>
                                    <th className="ow-check-cell">
                                        <input
                                            type="checkbox"
                                            className="ow-check"
                                            ref={selectAllRef}
                                            checked={pageAllSelected}
                                            disabled={!allDevice.length}
                                            onChange={toggleSelectPage}
                                            aria-label="Select all meters on this page"
                                            title="Select all meters on this page"
                                        />
                                    </th>
                                    <th>Meter</th>
                                    <th>Block</th>
                                    <th>Last online</th>
                                    <th>Supply</th>
                                    <th>Status</th>
                                    <th aria-label="Actions" />
                                </tr>
                            </thead>
                            <tbody>
                                {isDeviceLoading ? (
                                    [0, 1, 2, 3, 4, 5].map((i)=><tr key={i} className="bl-skel"><td colSpan={7}><span /></td></tr>)
                                ) : isDeviceError && !allDevice.length ? (
                                    <tr><td colSpan={7} className="ow-table-empty">Could not load devices. <button className="btn btn-link p-0" onClick={refetchDevice}>Try again</button></td></tr>
                                ) : !allDevice.length ? (
                                    <tr><td colSpan={7} className="ow-table-empty">
                                        {hasFilters
                                            ? <>No devices match these filters. <button className="btn btn-link p-0" onClick={clearFilters}>Clear filters</button></>
                                            : <>No devices yet. <button className="btn btn-link p-0" onClick={openAdd}>Add the first one</button></>}
                                    </td></tr>
                                ) : allDevice.map((x)=>{
                                    const data = parseData(x?.data);
                                    const lastOnline = getLastOnline(x);
                                    const online = isOnlineAt(lastOnline);
                                    const disabled = Number(data?.disabled) === 1;
                                    const hasOutput = data?.output !== undefined && data?.output !== null && data?.output !== '';
                                    const supplyOn = Number(data?.output) === 0;
                                    const bName = blockName(x.block_id);
                                    const mName = merchantName(x.merchant_id);
                                    return (
                                        <tr key={x.id ?? x.imei} className={`bl-row ${selected[x.imei] ? 'is-selected' : ''}`} onClick={()=>openDetail(x)}>
                                            <td className="ow-check-cell" onClick={(e)=>e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    className="ow-check"
                                                    checked={!!selected[x.imei]}
                                                    onChange={()=>toggleSelect(x)}
                                                    aria-label={`Select ${x.imei}`}
                                                />
                                            </td>
                                            <td>
                                                <div className="bl-name">
                                                    <span className={`bl-name__icon ${online ? 'is-online' : ''}`}><i className="fas fa-tachometer-alt" /></span>
                                                    <div>
                                                        <a className="bl-name__title ow-mono" href={'/dashboard/device_detail/' + x.imei}
                                                            onClick={(e)=>{ e.preventDefault(); e.stopPropagation(); openDetail(x); }}>
                                                            {x.imei}
                                                        </a>
                                                        <div className="bl-name__ref">{typeName(x.device_type)}</div>
                                                        {getSimPhone(x) ? (
                                                            <div className="bl-name__ref dl-sim" title="SIM number">
                                                                <i className="fas fa-sim-card" /> <span className="ow-mono">{getSimPhone(x)}</span>
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                {bName
                                                    ? <><div className="dl-block">{bName}</div>{mName ? <div className="bl-name__ref">{mName}</div> : null}</>
                                                    : <span className="ow-muted">—</span>}
                                            </td>
                                            <td title={formatDateTime(lastOnline)} className="dl-nowrap">
                                                <span className={`ow-dot ${online ? 'ow-dot--online' : ''}`} />
                                                {lastOnline ? timeAgo(lastOnline) : 'Never'}
                                            </td>
                                            <td>
                                                {!hasOutput ? <span className="ow-muted">—</span>
                                                    : supplyOn ? <span className="ow-pill ow-pill--success">On</span>
                                                    : <span className="ow-pill ow-pill--danger">Off</span>}
                                            </td>
                                            <td>{disabled ? <span className="ow-pill ow-pill--danger">Disabled</span> : <span className="ow-pill ow-pill--success">Enabled</span>}</td>
                                            <td className="text-end" onClick={(e)=>e.stopPropagation()}>
                                                <Dropdown align="end">
                                                    <Dropdown.Toggle variant="default" id={`device-actions-${x.imei}`} aria-label={`Actions for ${x.imei}`}>
                                                        <i>...</i>
                                                    </Dropdown.Toggle>
                                                    <Dropdown.Menu>
                                                        <Dropdown.Item onClick={()=>openDetail(x)}>
                                                            <i className="fas fa-eye mr-2"></i> View details
                                                        </Dropdown.Item>
                                                        <Dropdown.Item onClick={()=>openEdit(x)}>
                                                            <i className="fas fa-pen mr-2"></i> Edit
                                                        </Dropdown.Item>
                                                        <Dropdown.Item onClick={()=>openMoveModal([x.imei])}>
                                                            <i className="fas fa-exchange-alt mr-2"></i> Move to block
                                                        </Dropdown.Item>
                                                        {disabled
                                                            ? <Dropdown.Item onClick={()=>handleSetEnabled(x, true)} disabled={togglingEnabled}>
                                                                <i className="fas fa-check-circle mr-2"></i> Enable
                                                              </Dropdown.Item>
                                                            : <Dropdown.Item onClick={()=>handleSetEnabled(x, false)} disabled={togglingEnabled}>
                                                                <i className="fas fa-ban mr-2"></i> Disable
                                                              </Dropdown.Item>}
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
                            {pagination.total
                                ? <>Showing <b>{firstRow}–{lastRow}</b> of <b>{Number(pagination.total).toLocaleString()}</b> devices</>
                                : (isDeviceLoading ? 'Loading…' : 'No devices')}
                        </div>
                        <div className="ow-pager__controls">
                            <label className="ow-pager__size">
                                Rows
                                <select className="form-control form-control-sm" value={limit} onChange={(e)=>{ setLimit(Number(e.target.value)); setPage(1); }}>
                                    {PAGE_SIZES.map((n)=><option key={n} value={n}>{n}</option>)}
                                </select>
                            </label>
                            <button className="btn btn-sm btn-secondary" disabled={!pagination.has_prev || isDeviceFetching} onClick={()=>setPage(page - 1)} aria-label="Previous page">
                                <i className="fas fa-chevron-left" />
                            </button>
                            {pageWindow(currentPage, totalPages).map((p, i)=>
                                p === null
                                ? <span key={`gap-${i}`} className="ow-pager__gap">…</span>
                                : <button
                                    key={p}
                                    className={`btn btn-sm ${p === currentPage ? 'btn-primary' : 'btn-secondary'}`}
                                    disabled={isDeviceFetching && p !== page}
                                    onClick={()=>setPage(p)}
                                  >{p}</button>
                            )}
                            <button className="btn btn-sm btn-secondary" disabled={!pagination.has_next || isDeviceFetching} onClick={()=>setPage(page + 1)} aria-label="Next page">
                                <i className="fas fa-chevron-right" />
                            </button>
                        </div>
                    </div>
                </div>
           </div>

           <MoveToBlockModal
                show={moveModal.show}
                onHide={()=>setMoveModal((m)=>({ ...m, show: false }))}
                initialImeis={moveModal.imeis}
                merchantId={moveModal.merchantId}
                blocks={blocks}
                merchants={merchants}
                onDone={handleMoved}
           />

           <Modal show={!!formMode} onHide={()=>setFormMode(null)} centered>
                <Form onSubmit={handleSubmit}>
                    <Modal.Header closeButton>
                        <Modal.Title>{formMode === 'edit' ? 'Edit device' : 'Add device'}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form.Group className="mb-3" controlId="device-imei">
                            <Form.Label>IMEI</Form.Label>
                            <Form.Control type="text" className="ow-mono" value={imei} onChange={(e)=>setImei(e.target.value)}
                                readOnly={formMode === 'edit'} required autoFocus={formMode === 'add'} />
                            {formMode === 'edit' && <Form.Text muted>The IMEI identifies the meter and can't be changed.</Form.Text>}
                        </Form.Group>
                        <Form.Group className="mb-3" controlId="device-type">
                            <Form.Label>Device type</Form.Label>
                            <Form.Select value={deviceType} className="form-control" onChange={(e)=>setDeviceType(e.target.value)} required>
                                <option value="">Select device type</option>
                                {typeOptions.map((x)=><option key={x.id} value={x.id}>{x.name}</option>)}
                            </Form.Select>
                        </Form.Group>
                        <Form.Group className="mb-3" controlId="device-merchant">
                            <Form.Label>Merchant</Form.Label>
                            <Form.Select value={merchant} className="form-control" onChange={(e)=>handleChangeMerchant(e.target.value)} required>
                                <option value="">Select a merchant</option>
                                {merchants.map((x)=><option key={x.id} value={x.id}>{x?.name}</option>)}
                            </Form.Select>
                        </Form.Group>
                        <Form.Group className="mb-3" controlId="device-block">
                            <Form.Label>Block</Form.Label>
                            <Form.Select value={blockReference} className="form-control" onChange={(e)=>setBlockReference(e.target.value)} required disabled={!merchant}>
                                <option value="">{merchant ? (formBlocks.length ? 'Select a block' : 'This merchant has no blocks') : 'Select a merchant first'}</option>
                                {formBlocks.map((x)=><option key={x.id} value={x.reference}>{x?.name}</option>)}
                            </Form.Select>
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="secondary" onClick={()=>setFormMode(null)}>Cancel</Button>
                        <Button variant="primary" type="submit">{formMode === 'edit' ? 'Save changes' : 'Add device'}</Button>
                    </Modal.Footer>
                </Form>
           </Modal>
        </>
    );
}

export default Device;
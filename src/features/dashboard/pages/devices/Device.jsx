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
import { getLastOnline, isOnlineAt, timeAgo, formatDateTime } from './meterTime';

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
    const [merchantBlocks,setMerchantBlocks] = useState([]);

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
    const [showAddDeviceModal,setShowAddDeviceModal] = useState(false);
    const [showUpdateDeviceModal,setShowUpdateDeviceModal] = useState(false);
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


    const handleShowEditModal = (data)=>{
        setCurrentDevice(data);
        setImei(data?.imei);
        setDeviceType(data?.device_type);
        setMerchant(data?.merchant_id ?? "");
        var foundBlock = blocks.find(x=>x.id == data.block_id);
        setBlockReference(foundBlock?.reference);
        setMerchantBlocks(data?.merchant_id ? blocks.filter(x=>x.merchant_id == data.merchant_id) : blocks);
        setShowUpdateDeviceModal(true);
    }

    const handleHideEditModal = (data)=>{
        setShowUpdateDeviceModal(false);
    }

    const handleShowAddModal = (data)=>{
        setShowAddDeviceModal(true);
        setImei("");
        setDeviceType("");
        setMerchant("");
        setMerchantBlocks([]);
    }


    const handleHideAddModal = (data)=>{
        setShowAddDeviceModal(false);
    }


    const handleSubmitUpdateDevice = async (e)=>{
        e.preventDefault();
        try{
            setShowUpdateDeviceModal(false);
            setShowSpinner(true);
            const resp = await editDevice({
                imei: imei,
                device_type: deviceType,
                block_reference: blockReference,
                merchant: merchant
            }).unwrap();
            if(resp.success == true){
                setShowSpinner(false);
                Swal.fire({title: "Successfull", text:resp.message,icon:"success",timer:2000});
                refetchDevice();
            }
            else{
                setShowSpinner(false);
                Swal.fire({title: "Error", text:resp.message,icon:"warning",timer:2000});
            }
        }
        catch(err){
           setShowSpinner(false);
           setShowUpdateDeviceModal(true);
           Swal.fire({title: "Error", text:err?.data?.message,icon:"warning",timer:2000});
        }
    }


    const handleSubmitAddDevice = async(e)=>{
        e.preventDefault();
        try{
            setShowAddDeviceModal(false);
            setShowSpinner(true);
            const resp = await createDevice({
                imei: imei,
                device_type: deviceType,
                block_reference: blockReference,
                merchant: merchant
            }).unwrap();
            if(resp.success == true){
                setShowSpinner(false);
                Swal.fire({title: "Successfull", text:resp.message,icon:"success",timer:2000});
                refetchDevice();
            }
            else{
                setShowSpinner(false);
                Swal.fire({title: "Error", text:resp.message,icon:"warning",timer:2000});
            }
        }
        catch(err){
           setShowSpinner(false);
           setShowAddDeviceModal(true);
           Swal.fire({title: "Error", text:err?.data?.message,icon:"warning",timer:2000});
        }
        
    }


    const handleDeleteItem = async(data)=>{
          Swal.fire({
             title: `You are about to delete ${data.imei}`,
             text:'Are you sure you want to delete this device',
             icon: 'warning',
             showCancelButton: false,
             showDenyButton: true,
             confirmButtonText:'Yes',
             denyButtonText: ' No '
          }).then(async(result)=>{
               if(result.isConfirmed){
                    try{
                        setShowSpinner(true);
                        const resp = await deleteDevice({
                            imei: data.imei
                        }).unwrap();
                        if(resp.success == true){
                            setShowSpinner(false);
                            Swal.fire({title: "Successfull", text:resp.message,icon:"success",timer:2000});
                            if (allDevice.length === 1 && page > 1) setPage(page - 1);
                            else refetchDevice();
                        }
                        else{
                            setShowSpinner(false);
                            Swal.fire({title: "Error", text:resp.message,icon:"warning",timer:2000});
                        }
                    }
                    catch(err){
                        setShowSpinner(false);
                        Swal.fire({title: "Error", text:err?.data?.message,icon:"warning",timer:2000});
                    }
               }
               else{

               }
          })
    }


    const handleChangeMerchant = (data)=>{
         setMerchant(data);
         var filtered = blocks.filter(x=>{
              if(x.merchant_id == data){
                 return true;
              }
              else{
                 return false;
              }
         });

         setMerchantBlocks(filtered);
    } 

  

    return (
        <>
           <ProgressSpinner  show={showSpinner} />
           <div className="container-fluid ow-fill">
                <div className="card">
                    <div className="card-header">
                         <h1 className="card-title">Devices</h1>
                         <div className='row additional-option'>
                            <div className='col-md-3 col-lg-3 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text"><i className="fas fa-search" /></i>
                                    </span>
                                    <input
                                        className="form-control"
                                        type="search"
                                        placeholder="Search IMEI"
                                        value={searchText}
                                        onChange={(e)=>setSearchText(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div className='col-md-3 col-lg-3 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text">Merchant</i>
                                    </span>
                                    <select className="form-control" value={filterByMerchant} onChange={handleMerchantFilter}>
                                        <option value="">All</option>
                                        {
                                            merchantsData?.data?.length
                                            ? merchantsData.data.map((x)=>
                                              <option key={x.id} value={x.id}>{x?.name}</option>
                                            )
                                            :<></>
                                        }
                                    </select>
                                </div>
                            </div>
                            <div className='col-md-3 col-lg-3 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text">Block</i>
                                    </span>
                                    <select className="form-control" value={filterByBlock} onChange={handleFilterChange(setFilterByBlock)}>
                                        <option value="">All</option>
                                        {
                                            filterBlocks.map((x)=>
                                              <option key={x.id} value={x.id}>{x?.name}</option>
                                            )
                                        }
                                    </select>
                                </div>
                            </div>
                            <div className='col-md-3 col-lg-3 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text">Type</i>
                                    </span>
                                    <select className="form-control" value={filterByType} onChange={handleFilterChange(setFilterByType)}>
                                        <option value="">All</option>
                                        {
                                            typeOptions.map((x)=>
                                              <option key={x.id} value={x.id}>{x.name}</option>
                                            )
                                        }
                                    </select>
                                </div>
                            </div>
                         </div>

                         <div className="action-btn ow-header-actions">
                            <button className='btn btn-secondary' onClick={()=>openMoveModal([])}>
                                <i className='fas fa-exchange-alt'></i> Move by IMEI
                            </button>
                            <button className='btn btn-primary' onClick={handleShowAddModal}>
                                <i className='fa fa-plus'></i> Add
                            </button>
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
                         <table className="table table-hashed">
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
                                    <th>#</th>
                                    <th>Imei</th>
                                    <th>Block</th>
                                    <th>Type</th>
                                    <th>Last online</th>
                                    <th>Supply</th>
                                    <th>Enabled</th>
                                    <th></th>
                                </tr>
                             </thead>
                             <tbody>
                                 {
                                    isDeviceLoading
                                    ? <tr><td colSpan={9} className="ow-table-empty">Loading devices…</td></tr>
                                    : isDeviceError && !allDevice.length
                                    ? <tr><td colSpan={9} className="ow-table-empty">Could not load devices. <button className="btn btn-link p-0" onClick={refetchDevice}>Try again</button></td></tr>
                                    : !allDevice.length
                                    ? <tr><td colSpan={9} className="ow-table-empty">{hasFilters ? 'No devices match these filters.' : 'No devices yet.'}</td></tr>
                                    : allDevice.map((x,y)=>{
                                      const data = parseData(x?.data);
                                      const lastOnline = getLastOnline(x);
                                      const online = isOnlineAt(lastOnline);
                                      return (
                                      <tr key={x.id ?? x.imei} className={selected[x.imei] ? 'is-selected' : ''}>
                                          <td className="ow-check-cell">
                                              <input
                                                  type="checkbox"
                                                  className="ow-check"
                                                  checked={!!selected[x.imei]}
                                                  onChange={()=>toggleSelect(x)}
                                                  aria-label={`Select ${x.imei}`}
                                              />
                                          </td>
                                          <td>{firstRow + y}</td>
                                          <td>
                                              <a href={'/dashboard/device_detail/'+x.imei} onClick={(e)=>{ e.preventDefault(); navigate('/dashboard/device_detail/'+x.imei); }}>
                                                  {String(x.imei).substring(0,16)}
                                              </a>
                                          </td>
                                          <td>{blockName(x.block_id) || <span className="ow-muted">—</span>}</td>
                                          <td>{deviceTypes?.[x?.device_type] || typeOptions.find(t=>String(t.id)===String(x?.device_type))?.name || x?.device_type}</td>
                                          <td title={formatDateTime(lastOnline)}>
                                              <span className={`ow-dot ${online ? 'ow-dot--online' : ''}`} />
                                              {lastOnline ? timeAgo(lastOnline) : 'Never'}
                                          </td>
                                          <td>{data?.output == 0 ? <span className="ow-pill ow-pill--success">On</span> : <span className="ow-pill ow-pill--muted">Off</span>}</td>
                                          <td>{data?.disabled == 1 ? <span className="ow-pill ow-pill--danger">Disabled</span> : <span className="ow-pill ow-pill--success">Enabled</span>}</td>
                                          <td>
                                            <Dropdown>
                                                <Dropdown.Toggle variant="default" id={`device-actions-${x.imei}`}>
                                                    <i>...</i>
                                                </Dropdown.Toggle>

                                                <Dropdown.Menu>
                                                    <Dropdown.Item onClick={()=>handleShowEditModal(x)}>
                                                        <i className="fas fa-pen mr-2"></i> Update
                                                    </Dropdown.Item>
                                                    <Dropdown.Item onClick={()=>navigate('/dashboard/device_detail/'+x.imei)}>
                                                        <i className="fas fa-eye mr-2"></i> Detail
                                                    </Dropdown.Item>
                                                    {data?.disabled == 1
                                                        ? <Dropdown.Item onClick={()=>handleSetEnabled(x, true)} disabled={togglingEnabled}>
                                                            <i className="fas fa-check-circle mr-2"></i> Enable
                                                          </Dropdown.Item>
                                                        : <Dropdown.Item onClick={()=>handleSetEnabled(x, false)} disabled={togglingEnabled}>
                                                            <i className="fas fa-ban mr-2"></i> Disable
                                                          </Dropdown.Item>
                                                    }
                                                    <Dropdown.Item onClick={()=>handleDeleteItem(x)}>
                                                        <i className="fas fa-trash mr-2"></i> Trash
                                                    </Dropdown.Item>
                                                </Dropdown.Menu>
                                            </Dropdown>
                                          </td>
                                      </tr>
                                      );
                                    })
                                 }
                             </tbody>
                         </table>
                    </div>
                    <div className="card-footer ow-pager">
                        <div className="ow-pager__info">
                            {pagination.total
                                ? <>Showing <b>{firstRow}–{lastRow}</b> of <b>{Number(pagination.total).toLocaleString()}</b> devices</>
                                : (isDeviceLoading ? 'Loading…' : 'No devices')}
                            {hasFilters ? <button className="btn btn-link btn-sm ow-pager__clear" onClick={clearFilters}>Clear filters</button> : null}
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
                            {pageWindow(pagination.page || page, totalPages).map((p, i)=>
                                p === null
                                ? <span key={`gap-${i}`} className="ow-pager__gap">…</span>
                                : <button
                                    key={p}
                                    className={`btn btn-sm ${p === (pagination.page || page) ? 'btn-primary' : 'btn-secondary'}`}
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
                merchants={merchantsData?.data || []}
                onDone={handleMoved}
           />

           <Modal show={showAddDeviceModal} onHide={handleHideAddModal}>
                <Modal.Header closeButton>
                    <Modal.Title>Add device</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handleSubmitAddDevice}>
                        <Form.Group className="mb-3" controlId="imei">
                            <Form.Label>Imei</Form.Label>
                            <Form.Control
                                type="text"
                                value={imei}
                                onChange={(e)=>setImei(e.target.value)}
                                required
                            />
                        </Form.Group>
                        <Form.Group className="mb-3" controlId="device-type">
                            <Form.Label>Device Type</Form.Label>
                            <Form.Select    
                                value={deviceType}
                                className="form-control"
                                onChange={(e)=>setDeviceType(e.target.value)}
                                required
                            >
                                <option value="">Select device type</option>
                                {
                                    deviceTypesData?.data?.length
                                    ? deviceTypesData.data.map((x, y) =>
                                        <option key={x.id} value={x.id}>
                                            {x.name}
                                        </option>
                                    )
                                    : <></>
                                }
                            </Form.Select>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>Merchants</Form.Label>
                            <Form.Select    
                                value={merchant}
                                className="form-control"
                                onChange={(e)=>handleChangeMerchant(e.target.value)}
                                required
                            >
                                <option value="">-- Select merchants --</option>
                                 {
                                    merchantsData?.data?.length
                                    ? merchantsData.data.map((x,y)=>
                                        <option key={x.id} value={x.id}>
                                            {x?.name}
                                        </option>
                                    )
                                    :<></>
                                }
                            </Form.Select>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>Block</Form.Label>
                            <Form.Select    
                                value={blockReference}
                                className="form-control"
                                onChange={(e)=>setBlockReference(e.target.value)}
                                required
                            >
                                 {
                                    merchantBlocks?.length
                                    ? merchantBlocks.map((x,y)=>
                                        <option value={x.reference}>
                                            {x?.name}
                                        </option>
                                    )
                                    :<></>
                                }
                            </Form.Select>
                        </Form.Group>

                        <Button variant="primary" type="submit">
                            submit
                        </Button>


                    </Form>
                </Modal.Body>
            </Modal>

            <Modal show={showUpdateDeviceModal} onHide={handleHideEditModal}>
                <Modal.Header closeButton>
                    <Modal.Title>Edit Device</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handleSubmitUpdateDevice}>
                        <Form.Group className="mb-3" controlId="imei">
                            <Form.Label>Imei</Form.Label>
                            <Form.Control
                                type="text"
                                value={imei}
                                onChange={(e)=>setImei(e.target.value)}
                                required
                            />
                        </Form.Group>
                        <Form.Group className="mb-3" controlId="device-type">
                            <Form.Label>Device Type</Form.Label>
                            <Form.Select    
                                value={deviceType}
                                className="form-control"
                                onChange={(e)=>setDeviceType(e.target.value)}
                                required
                            >
                                <option value="">Select device type</option>
                                {
                                    deviceTypesData?.data?.length
                                    ? deviceTypesData.data.map((x, y) =>
                                        <option key={x.id} value={x.id}>
                                            {x.name}
                                        </option>
                                    )
                                    : <></>
                                }
                            </Form.Select>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>Merchants</Form.Label>
                            <Form.Select    
                                value={merchant}
                                className="form-control"
                                onChange={(e)=>handleChangeMerchant(e.target.value)}
                                required
                            >
                                <option value="">-- Select merchants --</option>
                                 {
                                    merchantsData?.data?.length
                                    ? merchantsData.data.map((x,y)=>
                                        <option key={x.id} value={x.id}>
                                            {x?.name}
                                        </option>
                                    )
                                    :<></>
                                }
                            </Form.Select>
                        </Form.Group>

                        <Form.Group className="mb-3" >
                            <Form.Label>Block</Form.Label>
                            <Form.Select    
                                value={blockReference}
                                className="form-control"
                                onChange={(e)=>setBlockReference(e.target.value)}
                                required
                            >
                                 {
                                    merchantBlocks?.length
                                    ? merchantBlocks.map((x,y)=>
                                        <option value={x.reference}>
                                            {x?.name}
                                        </option>
                                    )
                                    :<></>
                                }                               
                            </Form.Select>
                        </Form.Group>

                        <Button variant="primary" type="submit">
                            submit
                        </Button>                      
                    </Form>
                </Modal.Body>
            </Modal>

        </>
    );
}

export default Device;




import { useEffect, useMemo, useRef, useState } from 'react';
import {useGetBlocksQuery, useCreateBlockMutation, useEditBlockMutation, useDeleteBlockMutation, useBulkDeleteBlocksMutation} from './blockApiSlice';
import {useGetMerchantsQuery} from '../merchants/merchantApiSlice';
import { useSelector } from 'react-redux';
import { Modal, Button, Form,Dropdown } from 'react-bootstrap';
import Swal from 'sweetalert2';
import ProgressSpinner from '../../../../components/ProgressSpinner';
import { useNavigate } from 'react-router-dom';


const Block = (props)=>{
    
    const navigate = useNavigate();
    const energySource = useSelector((state)=>state.energySource.sources);
    const {data: blocks,isLoading: isBlockLoading, isSuccess: isBlockLoaded, refetch: refetchBlock} = useGetBlocksQuery();
    const {data: merchantsData, isLoading: isMerchantsLoading, isSuccess: isMerchantsLoaded} = useGetMerchantsQuery();
    const [createBlock,{isSuccess:isBlockSaveSuccess,isError: isBlockErrorSave}] = useCreateBlockMutation();
    const [editBlock,{isSuccess:isBlockUpdateSuccess,isError: isBlockErrorUpdate}] = useEditBlockMutation();
    const [deleteBlock,{isSuccess:isBlockDeleteSuccess,isError: isBlockErrorDelete}] = useDeleteBlockMutation();
    const [bulkDeleteBlocks,{isLoading: isBulkDeleting}] = useBulkDeleteBlocksMutation();



    const [allBlock,setAllBlock] = useState([]);
    const [showAddBlockModal,setShowAddBlockModal] = useState(false);
    const [showUpdateBlockModal,setShowUpdateBlockModal] = useState(false);
    const [currentBlock, setCurrentBlock] = useState(null);
    const [showSpinner,setShowSpinner] = useState(false);

    const [filterByName,setFilterByName] = useState("");
    const [selectedIds,setSelectedIds] = useState([]);
    const selectAllRef = useRef(null);

    
    const [name,setName] = useState("");
    const [address,setAddress] = useState("");
    const [longitude,setLongitude] = useState("");
    const [latitude,setLatitude] = useState("");
    const [capacity,setCapacity] = useState("");
    const [merchant,setMerchant] = useState("");


    
    useEffect(()=>{
        refetchBlock();
    },[]);

    useEffect(()=>{
    },[
        showAddBlockModal,
        showUpdateBlockModal,
        currentBlock,
        showSpinner
    ]);

    useEffect(()=>{
        if(blocks){
            setAllBlock(blocks.data);
        }
    },[
        blocks,
        isBlockLoaded,
        isBlockLoading
    ]);


    const handleShowEditModal = (data)=>{
        setCurrentBlock(data);
        setName(data?.name);
        setAddress(data?.address);
        setLongitude(data?.longitude);
        setLatitude(data?.latitude);
        setCapacity(data?.capacity);
        setMerchant(data?.merchant_id);
        setShowUpdateBlockModal(true);
    }

    const handleHideEditModal = (data)=>{
        setShowUpdateBlockModal(false);
    }

    const handleShowAddModal = (data)=>{
        setShowAddBlockModal(true);
        setName("");
        setAddress("");
        setLongitude("");
        setLatitude("");
        setCapacity("");
    }


    const handleHideAddModal = (data)=>{
        setShowAddBlockModal(false);
    }


    const handleSubmitUpdateBlock = async (e)=>{
        e.preventDefault();
        try{
            setShowUpdateBlockModal(false);
            setShowSpinner(true);
            const resp = await editBlock({
                id: currentBlock.id,
                name: name,
                address: address,
                longitude: longitude,
                latitude: latitude,
                capacity: capacity,
                merchant: merchant,
                reference: currentBlock.reference
            }).unwrap();
            if(resp.success == true){
                setShowSpinner(false);
                Swal.fire({title: "Successfull", text:resp.message,icon:"success",timer:2000});
                refetchBlock();
            }
            else{
                setShowSpinner(false);
                Swal.fire({title: "Error", text:resp.message,icon:"warning",timer:2000});
            }
        }
        catch(err){
           setShowSpinner(false);
           setShowUpdateBlockModal(true);
           Swal.fire({title: "Error", text:err?.data?.message,icon:"warning",timer:2000});
        }
    }


    const handleSubmitAddBlock = async(e)=>{
        e.preventDefault();
        try{
            setShowAddBlockModal(false);
            setShowSpinner(true);
            const resp = await createBlock({
                name: name,
                address: address,
                longitude: longitude,
                latitude: latitude,
                capacity: capacity,
                merchant: merchant
            }).unwrap();
            if(resp.success == true){
                setShowSpinner(false);
                Swal.fire({title: "Successfull", text:resp.message,icon:"success",timer:2000});
                refetchBlock();
            }
            else{
                setShowSpinner(false);
                Swal.fire({title: "Error", text:resp.message,icon:"warning",timer:2000});
            }
        }
        catch(err){
           setShowSpinner(false);
           setShowAddBlockModal(true);
           Swal.fire({title: "Error", text:err.data.message,icon:"warning",timer:2000});
        }
        
    }


    const handleDeleteItem = async(data)=>{
          Swal.fire({
             title: `You are about to delete ${data.name}`,
             text:'Are you sure you want to delete this Block',
             icon: 'warning',
             showCancelButton: false,
             showDenyButton: true,
             confirmButtonText:'Yes',
             denyButtonText: ' No '
          }).then(async(result)=>{
               if(result.isConfirmed){
                    try{
                        setShowSpinner(true);
                        const resp = await deleteBlock({
                            id: data.id,
                            reference: data.reference
                        }).unwrap();
                        if(resp?.success == true){
                            setShowSpinner(false);
                            Swal.fire({title: "Successfull", text:resp.message,icon:"success",timer:2000});
                            refetchBlock();
                        }
                        else{
                            setShowSpinner(false);
                            Swal.fire({title: "Error", text:resp?.message,icon:"warning",timer:2000});
                        }
                    }
                    catch(err){
                        setShowSpinner(false);
                        Swal.fire({title: "Error", text:err?.data?.message,icon:"error",timer:2000});
                    }
               }
               else{

               }
          })
    }


    // device_count from /block/read; null if the backend doesn't send it.
    const deviceCount = (block)=>{
        const n = Number(block?.device_count);
        return block?.device_count === undefined || block?.device_count === null || Number.isNaN(n) ? null : n;
    };

    // Only empty blocks can be deleted, so only they can be selected.
    const selectableRows = useMemo(
        ()=>(allBlock || []).filter((x)=>deviceCount(x) === 0),
        [allBlock]
    );
    const totalDevices = useMemo(()=>{
        const counts = (allBlock || []).map(deviceCount);
        return counts.some((c)=>c === null) ? null : counts.reduce((a, b)=>a + b, 0);
    },[allBlock]);
    const emptyCount = selectableRows.length;
    const selectedVisible = selectableRows.filter((x)=>selectedIds.includes(x.id)).length;
    const allSelectableChecked = selectableRows.length > 0 && selectedVisible === selectableRows.length;

    useEffect(()=>{
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = selectedVisible > 0 && !allSelectableChecked;
        }
    },[selectedVisible, allSelectableChecked]);

    // Drop selections that are no longer shown or no longer empty (after a search or a reload).
    useEffect(()=>{
        const allowed = new Set(selectableRows.map((x)=>x.id));
        setSelectedIds((prev)=>{
            const next = prev.filter((id)=>allowed.has(id));
            return next.length === prev.length ? prev : next;
        });
    },[selectableRows]);

    const toggleSelect = (id)=>{
        setSelectedIds((prev)=>prev.includes(id) ? prev.filter((x)=>x !== id) : [...prev, id]);
    };

    const toggleSelectAll = ()=>{
        if (allSelectableChecked) {
            const visible = new Set(selectableRows.map((x)=>x.id));
            setSelectedIds((prev)=>prev.filter((id)=>!visible.has(id)));
        } else {
            setSelectedIds((prev)=>Array.from(new Set([...prev, ...selectableRows.map((x)=>x.id)])));
        }
    };

    const clearSelection = ()=>setSelectedIds([]);

    const escapeHtml = (v)=>String(v ?? '').replace(/[&<>"']/g, (c)=>({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

    const handleBulkDelete = async ()=>{
        const ids = [...selectedIds];
        if (!ids.length) return;
        const names = (blocks?.data || []).filter((x)=>ids.includes(x.id)).map((x)=>x.name);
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
                title: deleted.length
                    ? `${deleted.length} block${deleted.length > 1 ? 's' : ''} deleted`
                    : 'No blocks deleted',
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

    const handleFilterData = (value)=>{
        setFilterByName(value);
        var filteredData = blocks.data.filter((x)=>{
            if(x?.name.toLowerCase().startsWith(value.trim().toLowerCase())){
                return true;
            }
            else{
                return false;
            }
       });

       setAllBlock(filteredData);
    }


    
  

    return (
        <>
           <ProgressSpinner  show={showSpinner} />
           <div className="container-fluid ow-fill">
                <div className="card">
                    <div className="card-header">
                         <h1 className="card-title">Blocks</h1>
                         <div className='row additional-option'>
                            <div className='col-md-8 col-lg-8 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text"><i className="fas fa-search" /></i>
                                    </span>
                                    <input className="form-control" type="search" placeholder="Search by name" value={filterByName} onChange={(e)=>handleFilterData(e.target.value)} />
                                </div>
                            </div>
                         </div>
                         <button className='btn btn-primary  action-btn' onClick={handleShowAddModal}>
                            <i className='fa fa-plus'></i> Add
                         </button>
                         {selectedIds.length > 0 && (
                            <div className="ow-bulkbar">
                                <span className="ow-bulkbar__count">
                                    <b>{selectedIds.length}</b> block{selectedIds.length > 1 ? 's' : ''} selected
                                </span>
                                <button className="btn btn-sm btn-link" onClick={clearSelection}>Clear</button>
                                <button className="btn btn-sm btn-danger" onClick={handleBulkDelete} disabled={isBulkDeleting}>
                                    <i className={`fas ${isBulkDeleting ? 'fa-spinner fa-spin' : 'fa-trash'}`} /> Delete selected
                                </button>
                            </div>
                         )}
                    </div>
                    <div className="card-body table-container">
                         <table className="table table-bordered">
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
                                    <th>#</th>
                                    <th>Name</th>
                                    <th>Reference</th>
                                    <th>Power Source</th>
                                    <th>Capacity (KW)</th>
                                    <th>Address</th>
                                    <th>Devices</th>
                                    <th></th>
                                </tr>
                             </thead>
                             <tbody>
                                 {
                                    isBlockLoading
                                    ? <tr><td colSpan={9} className="ow-table-empty">Loading blocks…</td></tr>
                                    : !allBlock?.length
                                    ? <tr><td colSpan={9} className="ow-table-empty">{filterByName ? 'No blocks match this search.' : 'No blocks yet.'}</td></tr>
                                    : allBlock.map((x,y)=>{
                                      const count = deviceCount(x);
                                      const selectable = count === 0;
                                      const checked = selectedIds.includes(x.id);
                                      return (
                                      <tr key={x.id ?? x.reference} className={checked ? 'is-selected' : ''}>
                                          <td className="ow-check-cell">
                                              <input
                                                  type="checkbox"
                                                  className="ow-check"
                                                  checked={checked}
                                                  disabled={!selectable}
                                                  onChange={()=>toggleSelect(x.id)}
                                                  aria-label={`Select ${x.name}`}
                                                  title={selectable ? `Select ${x.name}` : `${x.name} has ${count} device${count === 1 ? '' : 's'}; move or delete them before deleting the block`}
                                              />
                                          </td>
                                          <td>{y + 1}</td>
                                          <td>{x.name}</td>
                                          <td>{x?.reference}</td>
                                          <td>{energySource[x?.data?.source] ? energySource[x?.data?.source] : 'No power'}</td>
                                          <td>{x?.capacity}</td>
                                          <td>{x?.address}</td>
                                          <td>
                                              {count === null
                                                  ? <span className="ow-pill ow-pill--muted">—</span>
                                                  : <span className={`ow-pill ${count > 0 ? 'ow-pill--info' : 'ow-pill--muted'}`}>{count}</span>}
                                          </td>
                                          <td>
                                            <Dropdown>
                                                <Dropdown.Toggle variant="default" id={`block-actions-${x.id}`}>
                                                    <i>...</i>
                                                </Dropdown.Toggle>

                                                <Dropdown.Menu>
                                                    <Dropdown.Item onClick={()=>handleShowEditModal(x)}>
                                                        <i className="fas fa-pen mr-2"></i> Update
                                                    </Dropdown.Item>
                                                    <Dropdown.Item onClick={()=>navigate('/dashboard/Block_detail/'+x.reference)}>
                                                        <i className="fas fa-eye mr-2"></i> Detail
                                                    </Dropdown.Item>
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
                            {allBlock?.length
                                ? <>
                                    <b>{allBlock.length}</b> block{allBlock.length === 1 ? '' : 's'}
                                    {totalDevices !== null ? <> · <b>{totalDevices.toLocaleString()}</b> device{totalDevices === 1 ? '' : 's'}</> : null}
                                    {emptyCount ? <> · {emptyCount} empty</> : null}
                                  </>
                                : (isBlockLoading ? 'Loading…' : 'No blocks')}
                        </div>
                        <div className="ow-pager__info">Only empty blocks can be selected for deletion.</div>
                    </div>
                </div>
           </div>


           <Modal show={showAddBlockModal} onHide={handleHideAddModal}>
                <Modal.Header closeButton>
                    <Modal.Title>Add Block</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handleSubmitAddBlock}>
                        <Form.Group className="mb-3" >
                            <Form.Label>Name</Form.Label>
                            <Form.Control
                                type="text"
                                value={name}
                                onChange={(e)=>setName(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>Merchants</Form.Label>
                            <Form.Select    
                                value={merchant}
                                className="form-control"
                                onChange={(e)=>setMerchant(e.target.value)}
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
                            <Form.Label>Capacity (KW)</Form.Label>
                            <Form.Control
                                type="text"
                                value={capacity}
                                onChange={(e)=>setCapacity(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3" >
                            <Form.Label>Address</Form.Label>
                            <Form.Control
                                type="text"
                                value={address}
                                onChange={(e)=>setAddress(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3" >
                            <Form.Label>Longitude</Form.Label>
                            <Form.Control
                                type="text"
                                value={longitude}
                                onChange={(e)=>setLongitude(e.target.value)}
                                required
                            />
                        </Form.Group> 

                        <Form.Group className="mb-3" >
                            <Form.Label>Latitude</Form.Label>
                            <Form.Control
                                type="text"
                                value={latitude}
                                onChange={(e)=>setLatitude(e.target.value)}
                                required
                            />
                        </Form.Group>                        

                        <Button variant="primary" type="submit">
                            submit
                        </Button>


                    </Form>
                </Modal.Body>
            </Modal>

            <Modal show={showUpdateBlockModal} onHide={handleHideEditModal}>
                <Modal.Header closeButton>
                    <Modal.Title>Edit Block</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form onSubmit={handleSubmitUpdateBlock}>
                        <Form.Group className="mb-3" >
                            <Form.Label>Name</Form.Label>
                            <Form.Control
                                type="text"
                                value={name}
                                onChange={(e)=>setName(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>Merchants</Form.Label>
                            <Form.Select    
                                value={merchant}
                                className="form-control"
                                onChange={(e)=>setMerchant(e.target.value)}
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
                            <Form.Label>Capacity (KW)</Form.Label>
                            <Form.Control
                                type="text"
                                value={capacity}
                                onChange={(e)=>setCapacity(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3" >
                            <Form.Label>Address</Form.Label>
                            <Form.Control
                                type="text"
                                value={address}
                                onChange={(e)=>setAddress(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3" >
                            <Form.Label>Longitude</Form.Label>
                            <Form.Control
                                type="text"
                                value={longitude}
                                onChange={(e)=>setLongitude(e.target.value)}
                                required
                            />
                        </Form.Group> 

                        <Form.Group className="mb-3" >
                            <Form.Label>Latitude</Form.Label>
                            <Form.Control
                                type="text"
                                value={latitude}
                                onChange={(e)=>setLatitude(e.target.value)}
                                required
                            />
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

export default Block;
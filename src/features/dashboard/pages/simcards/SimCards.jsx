import { useEffect, useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import Swal from 'sweetalert2';
import { useGetSimcardsQuery, useUploadSimcardsMutation, useDeleteSimcardMutation } from './simcardApiSlice';
import ProgressSpinner from '../../../../components/ProgressSpinner';

const PAGE_SIZE = 50;

// SIM card lines: upload the network's Excel line list, search it, see which device has each SIM.
const SimCards = () => {
    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [inUse, setInUse] = useState("");
    const [page, setPage] = useState(1);
    const { data, isFetching, refetch } = useGetSimcardsQuery({ search, inUse, page, limit: PAGE_SIZE });
    const [uploadSimcards, { isLoading: isUploading }] = useUploadSimcardsMutation();
    const [deleteSimcard] = useDeleteSimcardMutation();

    const [showUpload, setShowUpload] = useState(false);
    const [file, setFile] = useState(null);
    const [applyToDevices, setApplyToDevices] = useState(true);

    // search as the user types, after a short pause
    useEffect(() => {
        const t = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 400);
        return () => clearTimeout(t);
    }, [searchInput]);

    const rows = data?.data || [];
    const meta = data?.meta || { total: 0, pages: 0 };

    const openUpload = () => { setFile(null); setApplyToDevices(true); setShowUpload(true); };

    const handleUpload = async (e) => {
        e.preventDefault();
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        fd.append("apply_to_devices", applyToDevices ? "true" : "false");
        try {
            const resp = await uploadSimcards(fd).unwrap();
            setShowUpload(false);
            const d = resp.data || {};
            const skipped = (d.skipped || []).slice(0, 10).map((s) => `Row ${s.row}: ${s.reason}`).join("<br/>");
            Swal.fire({
                icon: "success",
                title: "SIM list uploaded",
                html: `${resp.message}` + (skipped ? `<br/><br/><small>${skipped}${d.skipped_count > 10 ? "<br/>…" : ""}</small>` : ""),
            });
            setPage(1);
            refetch();
        } catch (err) {
            Swal.fire({ icon: "error", title: "Upload failed", text: err?.data?.message || "The file could not be uploaded" });
        }
    };

    const handleDelete = (sim) => {
        Swal.fire({
            title: `Remove ${sim.phone}?`,
            text: `ICCID ${sim.iccid} will be removed from the SIM list. Devices keep the phone number already saved in their data.`,
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Remove",
        }).then(async (r) => {
            if (!r.isConfirmed) return;
            try {
                await deleteSimcard(sim.iccid).unwrap();
                refetch();
            } catch (err) {
                Swal.fire({ icon: "error", title: "Could not remove", text: err?.data?.message || "" });
            }
        });
    };

    return (
        <>
            <ProgressSpinner show={isUploading} />
            <div className="container-fluid">
                <div className="card">
                    <div className="card-header">
                        <h1 className="card-title">SIM Cards</h1>
                        <div className='row additional-option'>
                            <div className='col-md-4 col-lg-4 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text">Search</i>
                                    </span>
                                    <input className="form-control" type="search" placeholder="Phone number or ICCID" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
                                </div>
                            </div>
                            <div className='col-md-4 col-lg-4 col-sm-12'>
                                <div className="input-group">
                                    <span className="input-group-prepend">
                                        <i className="input-group-text">In a device</i>
                                    </span>
                                    <select className="form-control" value={inUse} onChange={(e) => { setInUse(e.target.value); setPage(1); }}>
                                        <option value="">All</option>
                                        <option value="yes">Yes</option>
                                        <option value="no">No</option>
                                    </select>
                                </div>
                            </div>
                            <div className='col-md-4 col-lg-4 col-sm-12 text-end'>
                                <Button variant="primary" onClick={openUpload}>
                                    <i className="fas fa-file-upload"></i> Upload Excel
                                </Button>
                            </div>
                        </div>
                    </div>
                    <div className="card-body table-container">
                        <table className="table table-bordered">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Phone number</th>
                                    <th>ICCID</th>
                                    <th>Type</th>
                                    <th>Status</th>
                                    <th>Device(s)</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.length > 0
                                    ? rows.map((x, i) =>
                                        <tr key={x.iccid}>
                                            <td>{(page - 1) * PAGE_SIZE + i + 1}</td>
                                            <td className="dd-mono">{x.phone}</td>
                                            <td className="dd-mono">{x.iccid}</td>
                                            <td>{x.business_type || "-"}</td>
                                            <td>{x.status || "-"}</td>
                                            <td>{x.devices?.length ? x.devices.join(", ") : "-"}</td>
                                            <td>
                                                <Button size="sm" variant="outline-danger" onClick={() => handleDelete(x)} title="Remove from the SIM list">
                                                    <i className="fas fa-trash"></i>
                                                </Button>
                                            </td>
                                        </tr>)
                                    : <tr><td colSpan={7} className="text-center">{isFetching ? "Loading…" : "No SIM cards. Upload the network's line list to add them."}</td></tr>
                                }
                            </tbody>
                        </table>
                    </div>
                    <div className="card-footer d-flex justify-content-between align-items-center">
                        <span>{meta.total} SIM card(s)</span>
                        {meta.pages > 1 &&
                            <div>
                                <Button size="sm" variant="outline-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                                <span className="mx-2">Page {page} of {meta.pages}</span>
                                <Button size="sm" variant="outline-secondary" disabled={page >= meta.pages} onClick={() => setPage(page + 1)}>Next</Button>
                            </div>}
                    </div>
                </div>
            </div>

            <Modal show={showUpload} onHide={() => setShowUpload(false)}>
                <Form onSubmit={handleUpload}>
                    <Modal.Header closeButton>
                        <Modal.Title>Upload SIM line list</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form.Group className="mb-3" controlId="simcard-file">
                            <Form.Label>Excel file (.xlsx)</Form.Label>
                            <Form.Control type="file" required accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                            <Form.Text muted>
                                The network's export: columns <b>publicIdentifier</b> (phone number) and <b>simNumber</b> (ICCID), plus businessType, name, billingAccount and status. New SIMs are added and known ones updated; nothing is deleted.
                            </Form.Text>
                        </Form.Group>
                        <Form.Check
                            type="checkbox"
                            id="simcard-apply"
                            label="Also save each phone number on the device that has that SIM"
                            checked={applyToDevices}
                            onChange={(e) => setApplyToDevices(e.target.checked)}
                        />
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="secondary" onClick={() => setShowUpload(false)}>Cancel</Button>
                        <Button variant="primary" type="submit" disabled={!file || isUploading}>{isUploading ? "Uploading…" : "Upload"}</Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </>
    );
};

export default SimCards;

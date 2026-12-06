import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Grid,
  Paper,
  Typography,
  Button,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  IconButton,
  Modal,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Card,
  CardContent,
  InputAdornment,
  ToggleButtonGroup,
  ToggleButton,
  Fade,
  Backdrop,
  LinearProgress,
  Alert,
} from "@mui/material";
import {
  Add,
  Search,
  Visibility,
  LocalShipping,
  Close,
  ViewList,
  Map as MapIcon,
  ArrowDownward,
  Warning,
  Info,
  Error as ErrorIcon,
  CheckCircle,
  CloudUpload,
  Delete as DeleteIcon,
  Mic,
} from "@mui/icons-material";
import { emergencyAPI, transcriptionAPI } from "../services/api";
import { incidentPin, localEmergencyReports, useEmergencies, useOperationalEmergencies } from "../services/emergencyRecords";
import { formatETA, useFleet } from "../services/fleet";
import { geocodePickup } from "../services/tomtom";
import OperationsMap from "../components/OperationsMap";

const isActiveDispatch = (emergency) => ["en_route", "at_scene"].includes(emergency.status);

function displayEmergencyId(id) {
  const uuid = id.match(/^EMG-([0-9a-f]{8})-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
  return uuid ? `EMG-${uuid[1].toUpperCase()}` : id;
}

const ActiveEmergencies = () => {
  const navigate = useNavigate();
  const [view, setView] = useState("list");
  const emergencies = useOperationalEmergencies();
  const { error: recordsError, refresh } = useEmergencies();
  const [legacyReports] = useState(localEmergencyReports);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState("");
  const [actionError, setActionError] = useState("");
  const { error: fleetError } = useFleet();
  const [filteredEmergencies, setFilteredEmergencies] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [newEmergencyModalOpen, setNewEmergencyModalOpen] = useState(false);
  const [selectedEmergencyId, setSelectedEmergencyId] = useState(null);
  const selectedEmergency = emergencies.find(({ id }) => id === selectedEmergencyId);
  const [isCreating, setIsCreating] = useState(false);
  const [currentTime, setCurrentTime] = useState(Date.now()); // For real-time updates

  // New emergency form state
  const [newEmergencyForm, setNewEmergencyForm] = useState({
    type: "Medical Emergency",
    priority: "high",
    description: "",
    location: "",
    patientName: "",
    patientAge: "",
    patientPhone: "",
    victims: 1,
    specialRequirements: [],
    additionalNotes: "",
  });

  // Audio upload state
  const [audioFile, setAudioFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [transcriptionSuccess, setTranscriptionSuccess] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState(null);

  // Update time every second for live real-time display
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000); // Update every second

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let filtered = emergencies;

    if (searchQuery) {
      filtered = filtered.filter(
        (e) =>
          e.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.location.address.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    if (statusFilter !== "all") {
      filtered = filtered.filter((e) => e.status === statusFilter);
    }

    if (priorityFilter !== "all") {
      filtered = filtered.filter((e) => e.priority === priorityFilter);
    }

    setFilteredEmergencies(filtered);
  }, [searchQuery, statusFilter, priorityFilter, emergencies]);

  const handleViewEmergency = (emergency) => {
    setSelectedEmergencyId(emergency.id);
    setDetailModalOpen(true);
  };

  const handleCloseDetailModal = () => setDetailModalOpen(false);

  const handleDispatch = (emergency) => {
    if (emergency.status !== "awaiting_dispatch") return;

    navigate("/track", {
      state: { emergencyData: emergency, dispatchRequestId: window.crypto?.randomUUID?.() },
    });
  };

  const getPriorityChipColor = (priority) => {
    const colors = {
      critical: "error",
      high: "warning",
      medium: "info",
      low: "success",
    };
    return colors[priority] || "default";
  };

  const getStatusChipColor = (status) => {
    const colors = {
      new: "info",
      awaiting_dispatch: "warning",
      en_route: "primary",
      at_scene: "success",
      completed: "default",
    };
    return colors[status] || "default";
  };

  const getStatusText = (status) => {
    const statusMap = {
      new: "New",
      awaiting_dispatch: "Awaiting Dispatch",
      en_route: "En Route",
      at_scene: "At Scene",
      completed: "Completed",
    };
    return statusMap[status] || status;
  };

  const handleArchiveEmergency = async (emergencyId) => {
    if (!window.confirm("Archive this emergency report for all operators?")) return;
    setActionError("");
    try {
      await emergencyAPI.archive(emergencyId);
      await refresh();
    } catch (error) {
      setActionError(typeof error.response?.data?.detail === "string" ? error.response.data.detail : "Could not archive the emergency.");
    }
  };

  const importLocalReports = async () => {
    if (!window.confirm(`Copy ${legacyReports.length} local reports to the shared database? Historical dispatch assignments are excluded.`)) return;
    setImporting(true);
    setActionError("");
    try {
      const reportData = legacyReports.map((report) => ({ ...report, patientAge: report.patientAge || null }));
      const { imported, skipped } = await emergencyAPI.importReports(reportData);
      setImportSummary(`Imported ${imported} reports. ${skipped} already existed.`);
      await refresh();
    } catch {
      setActionError("Import failed. Check that the local reports have valid incident details.");
    } finally {
      setImporting(false);
    }
  };

  const timeSince = (dateString) => {
    if (!dateString) return "Unknown";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "Invalid Date";
    const seconds = Math.floor((currentTime - date) / 1000);

    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  };

  const getCounts = () => {
    return {
      critical: emergencies.filter((e) => e.priority === "critical").length,
      high: emergencies.filter((e) => e.priority === "high").length,
      medium: emergencies.filter((e) => e.priority === "medium").length,
      low: emergencies.filter((e) => e.priority === "low").length,
    };
  };

  const counts = getCounts();

  const handleCreateEmergency = async () => {
    // Validate form
    if (
      !newEmergencyForm.type ||
      !newEmergencyForm.description ||
      !newEmergencyForm.location
    ) {
      alert("Please fill in all required fields");
      return;
    }

    // Validate age if provided
    if (
      newEmergencyForm.patientAge &&
      (parseInt(newEmergencyForm.patientAge) < 0 ||
        parseInt(newEmergencyForm.patientAge) > 150)
    ) {
      alert("Please enter a valid age");
      return;
    }

    setIsCreating(true);
    setActionError("");
    const pickup = await geocodePickup(newEmergencyForm.location).catch(() => null);
    const newEmergency = {
      type: newEmergencyForm.type,
      description: newEmergencyForm.description,
      priority: newEmergencyForm.priority,
      location: pickup || { address: newEmergencyForm.location },
      timeReported: new Date().toISOString(),
      patientName: newEmergencyForm.patientName || "Unknown",
      patientAge: newEmergencyForm.patientAge || null,
      patientPhone: newEmergencyForm.patientPhone || null,
      victims: parseInt(newEmergencyForm.victims) || 1,
      specialRequirements: newEmergencyForm.specialRequirements,
      additionalNotes: newEmergencyForm.additionalNotes,
    };

    // Add to emergencies list
    try {
      await emergencyAPI.create(newEmergency);
      await refresh();
    } catch {
      setActionError("Could not save the emergency. Check the incident details and your backend connection.");
      return;
    } finally {
      setIsCreating(false);
    }

    // Reset form
    setNewEmergencyForm({
      type: "Medical Emergency",
      priority: "high",
      description: "",
      location: "",
      patientName: "",
      patientAge: "",
      patientPhone: "",
      victims: 1,
      specialRequirements: [],
      additionalNotes: "",
    });

    setAudioFile(null);
    setTranscriptionSuccess(false);
    setTranscriptionError(null);
    setNewEmergencyModalOpen(false);
    alert("Emergency saved. Assign an ambulance from Active Emergencies when you're ready.");
  };

  const handleFormChange = (field, value) => {
    setNewEmergencyForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleAudioUpload = async () => {
    if (!audioFile) {
      setTranscriptionError("Please select an audio file first");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setTranscriptionError(null);

    try {
      // Simulate progress
      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => {
          if (prev >= 90) {
            clearInterval(progressInterval);
            return 90;
          }
          return prev + 10;
        });
      }, 500);

      // Upload and transcribe
      const result = await transcriptionAPI.uploadAndTranscribe(audioFile);

      clearInterval(progressInterval);
      setUploadProgress(100);
      setTranscriptionSuccess(true);

      // Auto-fill form with extracted data
      if (result && result.extracted_data) {
        const data = result.extracted_data;

        setNewEmergencyForm((prev) => ({
          ...prev,
          type: data.emergency_type || prev.type,
          priority: data.severity ? data.severity.toLowerCase() : prev.priority,
          description: Array.isArray(data.symptoms)
            ? data.symptoms.join(", ")
            : data.symptoms || prev.description,
          location: data.location || prev.location,
          patientName: data.patient_name || prev.patientName,
          patientAge: data.patient_age
            ? String(data.patient_age)
            : prev.patientAge,
          patientPhone: data.patient_phone || prev.patientPhone,
          specialRequirements: Array.isArray(data.special_requirements)
            ? data.special_requirements
            : prev.specialRequirements,
          additionalNotes: [
            data.consciousness ? `Consciousness: ${data.consciousness}` : "",
            data.breathing ? `Breathing: ${data.breathing}` : "",
            data.caller_name ? `Caller: ${data.caller_name}` : "",
            data.caller_phone ? `Phone: ${data.caller_phone}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        }));
      }
    } catch (err) {
      setTranscriptionError(
        err.response?.data?.message || "Failed to process audio file"
      );
      console.error("Upload error:", err);
    } finally {
      setIsUploading(false);
    }
  };

  // Handle ambulance selection workflow
  const handlePickAmbulance = () => {
    if (!newEmergencyForm.description) {
      alert(
        "Please fill in at least the description before picking an ambulance"
      );
      return;
    }

    if (!newEmergencyForm.location.trim()) return;

    // Navigate to Track page with emergency data
    navigate("/track", {
      state: {
        dispatchRequestId: crypto.randomUUID(),
        emergencyData: newEmergencyForm,
      },
    });
  };

  return (
    <Box sx={{ minWidth: 0 }}>
        {fleetError && <Alert severity="warning" sx={{ mb: 2 }}>{fleetError}</Alert>}
        {recordsError && <Alert severity="warning" sx={{ mb: 2 }}>{recordsError}</Alert>}
        {actionError && !newEmergencyModalOpen && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}
        {importSummary && <Alert severity="success" sx={{ mb: 2 }}>{importSummary}</Alert>}
        {legacyReports.length > 0 && !importSummary && (
          <Alert severity="info" sx={{ mb: 2 }} action={<Button onClick={importLocalReports} disabled={importing}>Import local reports</Button>}>
            This browser has {legacyReports.length} reports from before shared storage.
          </Alert>
        )}
        {/* Page Header */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            mb: 3,
            flexWrap: "wrap",
            gap: 2,
          }}
        >
          <Box>
            <Typography variant="h4" fontWeight="bold" color="text.primary">
              Active Emergencies
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Monitor and manage all emergency incidents
            </Typography>
          </Box>
          <Button
            variant="contained"
            color="error"
            startIcon={<Add />}
            onClick={() => setNewEmergencyModalOpen(true)}
          >
            New Emergency
          </Button>
        </Box>

        {/* Quick Stats */}
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 6, sm: 3 }}>
            <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)" }}>
              <Box display="flex" alignItems="center">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    bgcolor: "error.soft",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mr: 2,
                  }}
                >
                  <ErrorIcon sx={{ color: "error.main" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold" color="error.main">
                    {counts.critical}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Critical
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)" }}>
              <Box display="flex" alignItems="center">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    bgcolor: "warning.soft",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mr: 2,
                  }}
                >
                  <Warning sx={{ color: "warning.main" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold" color="warning.main">
                    {counts.high}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    High
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)" }}>
              <Box display="flex" alignItems="center">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    bgcolor: "info.soft",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mr: 2,
                  }}
                >
                  <Info sx={{ color: "info.main" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold" color="info.main">
                    {counts.medium}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Medium
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)" }}>
              <Box display="flex" alignItems="center">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    bgcolor: "success.soft",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mr: 2,
                  }}
                >
                  <CheckCircle sx={{ color: "success.main" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold" color="success.main">
                    {counts.low}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Low
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
        </Grid>

        {/* Filters and View Switcher */}
        <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)", mb: 3 }}>
          <Box
            display="flex"
            justifyContent="space-between"
            alignItems="center"
            flexWrap="wrap"
            gap={2}
          >
            <Box display="flex" alignItems="center" gap={1}>
              <Typography variant="body2" fontWeight={500}>
                View:
              </Typography>
              <ToggleButtonGroup
                value={view}
                exclusive
                onChange={(e, newView) => newView && setView(newView)}
                size="small"
              >
                <ToggleButton value="list">
                  <ViewList sx={{ mr: 0.5, fontSize: 18 }} /> List
                </ToggleButton>
                <ToggleButton value="map">
                  <MapIcon sx={{ mr: 0.5, fontSize: 18 }} /> Map
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>

            <Box display="flex" gap={1} flexWrap="wrap">
              <TextField
                size="small"
                placeholder="Search emergencies..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search fontSize="small" />
                    </InputAdornment>
                  ),
                }}
                sx={{ minWidth: 200 }}
              />
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Status</InputLabel>
                <Select
                  value={statusFilter}
                  label="Status"
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <MenuItem value="all">All Status</MenuItem>
                  <MenuItem value="new">New</MenuItem>
                  <MenuItem value="awaiting_dispatch">
                    Awaiting Dispatch
                  </MenuItem>
                  <MenuItem value="en_route">En Route</MenuItem>
                  <MenuItem value="at_scene">At Scene</MenuItem>
                  <MenuItem value="completed">Completed</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Priority</InputLabel>
                <Select
                  value={priorityFilter}
                  label="Priority"
                  onChange={(e) => setPriorityFilter(e.target.value)}
                >
                  <MenuItem value="all">All Priority</MenuItem>
                  <MenuItem value="critical">Critical</MenuItem>
                  <MenuItem value="high">High</MenuItem>
                  <MenuItem value="medium">Medium</MenuItem>
                  <MenuItem value="low">Low</MenuItem>
                </Select>
              </FormControl>
            </Box>
          </Box>
        </Paper>

        {/* List View */}
        {view === "list" && (
          <Paper
            elevation={0}
            sx={{ border: "1px solid var(--app-border)", overflow: "hidden" }}
          >
            <TableContainer>
              <Table>
                <TableHead sx={{ bgcolor: "var(--app-raised)" }}>
                  <TableRow>
                    <TableCell>
                      <Box display="flex" alignItems="center">
                        ID <ArrowDownward sx={{ fontSize: 16, ml: 0.5 }} />
                      </Box>
                    </TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Priority</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Location</TableCell>
                    <TableCell>Reported</TableCell>
                    <TableCell>Assigned Unit</TableCell>
                    <TableCell>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredEmergencies.map((emergency) => (
                    <TableRow
                      key={emergency.id}
                      hover
                      sx={{ cursor: "pointer" }}
                    >
                      <TableCell>
                        <Typography variant="body2" fontWeight={600} title={emergency.id}>
                          {displayEmergencyId(emergency.id)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={500}>
                          {emergency.type}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: "block", maxWidth: 200 }}
                        >
                          {emergency.description}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={emergency.priority.toUpperCase()}
                          size="small"
                          color={getPriorityChipColor(emergency.priority)}
                        />
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={getStatusText(emergency.status)}
                          size="small"
                          color={getStatusChipColor(emergency.status)}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {emergency.location.address}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {new Date(
                            emergency.timeReported
                          ).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {timeSince(emergency.timeReported)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        {emergency.assignedAmbulanceId ? (
                          <>
                            <Typography variant="body2">{emergency.assignedAmbulanceId}</Typography>
                            {emergency.status === "en_route" && emergency.journey && <Typography variant="caption">Pickup ETA {formatETA(emergency.journey.seconds_remaining)}</Typography>}
                          </>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Not assigned
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Box display="flex" gap={1}>
                          <IconButton
                            size="small"
                            color="primary"
                            onClick={() => handleViewEmergency(emergency)}
                            title="View Details"
                          >
                            <Visibility fontSize="small" />
                          </IconButton>
                          {emergency.assignedAmbulanceId &&
                            emergency.dispatchId && isActiveDispatch(emergency) && (
                              <IconButton
                                size="small"
                                sx={{
                                  bgcolor: "info.main",
                                  color: "info.contrastText",
                                  "&:hover": { bgcolor: "info.dark" },
                                }}
                                onClick={() =>
                                  navigate(`/live-tracking/${emergency.dispatchId}`)
                                }
                                title="Track on Map"
                              >
                                <MapIcon fontSize="small" />
                              </IconButton>
                            )}
                          {emergency.status === "awaiting_dispatch" && (
                            <IconButton
                              size="small"
                              color="error"
                              title="Assign ambulance"
                              onClick={() => handleDispatch(emergency)}
                            >
                              <LocalShipping fontSize="small" />
                            </IconButton>
                          )}
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => handleArchiveEmergency(emergency.id)}
                            disabled={isActiveDispatch(emergency) && Boolean(emergency.assignedAmbulanceId)}
                            title="Archive Emergency"
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Box
              sx={{
                p: 2,
                display: "flex",
                justifyContent: "space-between",
                borderTop: "1px solid var(--app-border)",
              }}
            >
              <Typography variant="body2" color="text.secondary">
                Showing {filteredEmergencies.length} of {emergencies.length}{" "}
                emergencies
              </Typography>
            </Box>
          </Paper>
        )}

        {/* Map View */}
        {view === "map" && (
          <Paper
            elevation={0}
            sx={{ border: "1px solid var(--app-border)", overflow: "hidden" }}
          >
            <OperationsMap label="Emergency incidents" height="70vh" points={filteredEmergencies.map(incidentPin)} />
          </Paper>
        )}

        {/* Emergency Detail Modal */}
        <Modal
          open={detailModalOpen}
          onClose={handleCloseDetailModal}
          closeAfterTransition
          BackdropComponent={Backdrop}
          BackdropProps={{ timeout: 500 }}
        >
          <Fade in={detailModalOpen}>
            <Box
              sx={{
                position: "absolute",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                width: { xs: "90%", sm: 600 },
                maxHeight: "90vh",
                overflow: "auto",
                bgcolor: "background.paper",
                borderRadius: 2,
                boxShadow: 24,
              }}
            >
              {selectedEmergency && (
                <>
                  <Box
                    sx={{
                      p: 2,
                      borderBottom: "1px solid var(--app-border)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Typography variant="h6" fontWeight={600}>
                      Emergency Detail
                    </Typography>
                    <IconButton size="small" onClick={handleCloseDetailModal}>
                      <Close />
                    </IconButton>
                  </Box>
                  <Box sx={{ p: 3 }}>
                    <Box
                      display="flex"
                      justifyContent="space-between"
                      alignItems="start"
                      mb={2}
                    >
                      <Box>
                        <Typography variant="h5" fontWeight={600}>
                          {selectedEmergency.type}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          ID: {selectedEmergency.id}
                        </Typography>
                      </Box>
                      <Chip
                        label={selectedEmergency.priority.toUpperCase()}
                        color={getPriorityChipColor(selectedEmergency.priority)}
                      />
                    </Box>

                    <Typography variant="body1" color="text.secondary" mb={3}>
                      {selectedEmergency.description}
                    </Typography>

                    <Grid container spacing={2} mb={3}>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          STATUS
                        </Typography>
                        <Typography variant="body1" fontWeight={500}>
                          {getStatusText(selectedEmergency.status)}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          LOCATION
                        </Typography>
                        <Typography variant="body1" fontWeight={500}>
                          {selectedEmergency.location.address}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          REPORTED
                        </Typography>
                        <Typography variant="body1" fontWeight={500}>
                          {new Date(
                            selectedEmergency.timeReported
                          ).toLocaleString()}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {timeSince(selectedEmergency.timeReported)}
                        </Typography>
                      </Grid>
                      <Grid size={{ xs: 6 }}>
                        <Typography variant="caption" color="text.secondary">
                          VICTIMS
                        </Typography>
                        <Typography variant="body1" fontWeight={500}>
                          {selectedEmergency.victims}{" "}
                          {selectedEmergency.victims === 1
                            ? "person"
                            : "people"}
                        </Typography>
                      </Grid>
                    </Grid>

                    {selectedEmergency.specialRequirements &&
                      selectedEmergency.specialRequirements.length > 0 && (
                        <Box mb={3}>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            gutterBottom
                          >
                            SPECIAL REQUIREMENTS
                          </Typography>
                          <Box display="flex" flexWrap="wrap" gap={1} mt={1}>
                            {selectedEmergency.specialRequirements.map(
                              (req, index) => (
                                <Chip
                                  key={index}
                                  label={req}
                                  size="small"
                                  color="primary"
                                  variant="outlined"
                                />
                              )
                            )}
                          </Box>
                        </Box>
                      )}

                    {selectedEmergency.assignedAmbulanceId ? (
                      <Box mb={3}>
                        <Typography variant="caption" color="text.secondary">
                          ASSIGNED AMBULANCE
                        </Typography>
                        <Card sx={{ mt: 1, bgcolor: "var(--app-raised)" }}>
                          <CardContent>
                            <Box display="flex" alignItems="center">
                              <Box
                                sx={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: "50%",
                                  bgcolor: "info.main",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  mr: 2,
                                }}
                              >
                                <LocalShipping sx={{ color: "info.contrastText" }} />
                              </Box>
                              <Box>
                                <Typography variant="body1" fontWeight={600}>
                                  {selectedEmergency.assignedAmbulanceId}
                                </Typography>
                                {selectedEmergency.status === "en_route" && (
                                  <Typography variant="caption" color="text.secondary">
                                    ETA:{" "}
                                    {selectedEmergency.journey ? formatETA(selectedEmergency.journey.seconds_remaining) : selectedEmergency.timeEstimatedArrival || "—"}
                                  </Typography>
                                )}
                              </Box>
                            </Box>
                          </CardContent>
                        </Card>
                      </Box>
                    ) : selectedEmergency.status === "awaiting_dispatch" && (
                      <Box
                        mb={3}
                        sx={{
                          p: 2,
                          bgcolor: "warning.soft",
                          border: 1,
                          borderColor: "divider",
                          borderRadius: 1,
                        }}
                      >
                        <Box display="flex">
                          <Warning sx={{ color: "warning.main", mr: 1 }} />
                          <Box>
                            <Typography
                              variant="body2"
                              fontWeight={600}
                              color="warning.main"
                            >
                              No ambulance assigned
                            </Typography>
                            <Typography variant="caption" color="warning.main">
                              This emergency is awaiting dispatch.
                            </Typography>
                          </Box>
                        </Box>
                      </Box>
                    )}

                    <OperationsMap label="Pickup location" height={240} points={[incidentPin(selectedEmergency)]} />
                  </Box>
                  <Box
                    sx={{
                      p: 2,
                      borderTop: "1px solid var(--app-border)",
                      bgcolor: "var(--app-raised)",
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: 1,
                    }}
                  >
                    <Button variant="outlined" onClick={handleCloseDetailModal}>
                      Close
                    </Button>
                    {selectedEmergency.status === "awaiting_dispatch" && (
                      <Button
                        variant="contained"
                        color="primary"
                        startIcon={<LocalShipping />}
                        onClick={() => handleDispatch(selectedEmergency)}
                      >
                        Dispatch
                      </Button>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Fade>
        </Modal>

        {/* New Emergency Modal */}
        <Modal
          open={newEmergencyModalOpen}
          onClose={() => setNewEmergencyModalOpen(false)}
          closeAfterTransition
          BackdropComponent={Backdrop}
          BackdropProps={{ timeout: 500 }}
        >
          <Fade in={newEmergencyModalOpen}>
            <Box
              sx={{
                position: "absolute",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                width: { xs: "95%", sm: "85%", md: 900, lg: 1000 },
                maxHeight: "90vh",
                overflow: "auto",
                bgcolor: "background.paper",
                borderRadius: 2,
                boxShadow: 24,
              }}
            >
              <Box
                sx={{
                  p: 2,
                  borderBottom: "1px solid var(--app-border)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Typography variant="h6" fontWeight={600}>
                  Report New Emergency
                </Typography>
                <IconButton
                  size="small"
                  onClick={() => setNewEmergencyModalOpen(false)}
                >
                  <Close />
                </IconButton>
              </Box>
              {actionError && <Alert severity="error" sx={{ mx: 2, mt: 1 }}>{actionError}</Alert>}
              <Box sx={{ p: 3 }}>
                {/* Audio Upload Section */}
                <Paper
                  elevation={0}
                  sx={{
                    p: 3,
                    mb: 3,
                    border: "2px dashed var(--app-border)",
                    borderRadius: 2,
                    bgcolor: "var(--app-raised)",
                    textAlign: "center",
                  }}
                >
                  <Mic sx={{ fontSize: 48, color: "info.main", mb: 2 }} />
                  <Typography variant="h6" gutterBottom>
                    Upload Emergency Call Recording
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: 2 }}
                  >
                    Upload an MP3 file and we'll automatically extract emergency
                    details using AI
                  </Typography>

                  {!audioFile ? (
                    <Button
                      variant="outlined"
                      component="label"
                      startIcon={<CloudUpload />}
                    >
                      Select Audio File
                      <input
                        type="file"
                        hidden
                        accept="audio/mp3,audio/mpeg"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            setAudioFile(e.target.files[0]);
                            setTranscriptionError(null);
                          }
                        }}
                      />
                    </Button>
                  ) : (
                    <Box>
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 1,
                          mb: 2,
                        }}
                      >
                        <Mic sx={{ color: "info.main" }} />
                        <Typography variant="body2">
                          {audioFile.name}
                        </Typography>
                        <IconButton
                          size="small"
                          onClick={() => {
                            setAudioFile(null);
                            setTranscriptionSuccess(false);
                            setTranscriptionError(null);
                          }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Box>

                      {isUploading && (
                        <Box sx={{ mb: 2 }}>
                          <LinearProgress
                            variant="determinate"
                            value={uploadProgress}
                          />
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ mt: 1 }}
                          >
                            Processing... {uploadProgress}%
                          </Typography>
                        </Box>
                      )}

                      {transcriptionSuccess && (
                        <Alert severity="success" sx={{ mb: 2 }}>
                          Audio processed successfully! Form fields have been
                          auto-filled.
                        </Alert>
                      )}

                      {transcriptionError && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                          {transcriptionError}
                        </Alert>
                      )}

                      {!transcriptionSuccess && !isUploading && (
                        <Button
                          variant="contained"
                          onClick={handleAudioUpload}
                          disabled={isUploading}
                        >
                          Process Audio
                        </Button>
                      )}
                    </Box>
                  )}
                </Paper>

                {/* Form Fields */}
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Emergency Type</InputLabel>
                      <Select
                        label="Emergency Type"
                        value={newEmergencyForm.type}
                        onChange={(e) =>
                          handleFormChange("type", e.target.value)
                        }
                      >
                        <MenuItem value="Medical Emergency">
                          Medical Emergency
                        </MenuItem>
                        <MenuItem value="Heart Attack">Heart Attack</MenuItem>
                        <MenuItem value="Cardiac Emergency">
                          Cardiac Emergency
                        </MenuItem>
                        <MenuItem value="Traffic Accident">
                          Traffic Accident
                        </MenuItem>
                        <MenuItem value="Severe Car Accident">
                          Severe Car Accident
                        </MenuItem>
                        <MenuItem value="Fire">Fire</MenuItem>
                        <MenuItem value="Fall Injury">Fall Injury</MenuItem>
                        <MenuItem value="Respiratory Distress">
                          Respiratory Distress
                        </MenuItem>
                        <MenuItem value="Respiratory Failure">
                          Respiratory Failure
                        </MenuItem>
                        <MenuItem value="Breathing Difficulty">
                          Breathing Difficulty
                        </MenuItem>
                        <MenuItem value="Stroke">Stroke</MenuItem>
                        <MenuItem value="Other">Other</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Priority</InputLabel>
                      <Select
                        label="Priority"
                        value={newEmergencyForm.priority}
                        onChange={(e) =>
                          handleFormChange("priority", e.target.value)
                        }
                      >
                        <MenuItem value="low">Low</MenuItem>
                        <MenuItem value="medium">Medium</MenuItem>
                        <MenuItem value="high">High</MenuItem>
                        <MenuItem value="critical">Critical</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Patient Name"
                      value={newEmergencyForm.patientName}
                      onChange={(e) =>
                        handleFormChange("patientName", e.target.value)
                      }
                      placeholder="Enter patient name"
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Patient Age"
                      type="number"
                      value={newEmergencyForm.patientAge}
                      onChange={(e) =>
                        handleFormChange("patientAge", e.target.value)
                      }
                      placeholder="Enter patient age"
                      inputProps={{ min: 0, max: 150 }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Patient Phone"
                      value={newEmergencyForm.patientPhone}
                      onChange={(e) =>
                        handleFormChange("patientPhone", e.target.value)
                      }
                      placeholder="Enter patient phone number"
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      multiline
                      rows={3}
                      size="small"
                      label="Description"
                      placeholder="Describe the emergency situation..."
                      value={newEmergencyForm.description}
                      onChange={(e) =>
                        handleFormChange("description", e.target.value)
                      }
                      required
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Location"
                      placeholder="Address or coordinates"
                      value={newEmergencyForm.location}
                      onChange={(e) =>
                        handleFormChange("location", e.target.value)
                      }
                      required
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label="Number of Victims"
                      value={newEmergencyForm.victims}
                      onChange={(e) =>
                        handleFormChange("victims", e.target.value)
                      }
                      inputProps={{ min: 1 }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <FormControl fullWidth size="small" sx={{ width: "100%" }}>
                      <InputLabel>Special Requirements</InputLabel>
                      <Select
                        label="Special Requirements"
                        multiple
                        value={newEmergencyForm.specialRequirements}
                        onChange={(e) =>
                          handleFormChange(
                            "specialRequirements",
                            e.target.value
                          )
                        }
                        sx={{ width: "100%" }}
                        MenuProps={{
                          PaperProps: {
                            style: {
                              maxHeight: 300,
                            },
                          },
                        }}
                      >
                        <MenuItem value="Cardiac Care">Cardiac Care</MenuItem>
                        <MenuItem value="Defibrillator">Defibrillator</MenuItem>
                        <MenuItem value="Oxygen Support">
                          Oxygen Support
                        </MenuItem>
                        <MenuItem value="Respiratory Support">
                          Respiratory Support
                        </MenuItem>
                        <MenuItem value="Respiratory Care">
                          Respiratory Care
                        </MenuItem>
                        <MenuItem value="Trauma Team">Trauma Team</MenuItem>
                        <MenuItem value="Trauma Care">Trauma Care</MenuItem>
                        <MenuItem value="Stroke Protocol">
                          Stroke Protocol
                        </MenuItem>
                        <MenuItem value="Critical Care">Critical Care</MenuItem>
                        <MenuItem value="Multiple Units">
                          Multiple Units
                        </MenuItem>
                        <MenuItem value="Basic Life Support">
                          Basic Life Support
                        </MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      multiline
                      rows={2}
                      size="small"
                      label="Additional Notes"
                      placeholder="Any additional information..."
                      value={newEmergencyForm.additionalNotes}
                      onChange={(e) =>
                        handleFormChange("additionalNotes", e.target.value)
                      }
                    />
                  </Grid>
                </Grid>
              </Box>
              <Box
                sx={{
                  p: 2,
                  borderTop: "1px solid var(--app-border)",
                  bgcolor: "var(--app-raised)",
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 1,
                }}
              >
                <Button
                  variant="outlined"
                  onClick={() => {
                    setNewEmergencyModalOpen(false);
                  }}
                >
                  Cancel
                </Button>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <Button
                    variant="outlined"
                    onClick={handleCreateEmergency}
                    disabled={isCreating || !newEmergencyForm.location || !newEmergencyForm.description}
                  >
                    Save for later
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<LocalShipping />}
                    onClick={handlePickAmbulance}
                    disabled={isCreating || !newEmergencyForm.location || !newEmergencyForm.description}
                  >
                    Review ambulance routes
                  </Button>
                </Box>
              </Box>

            </Box>
          </Fade>
        </Modal>
    </Box>
  );
};

export default ActiveEmergencies;

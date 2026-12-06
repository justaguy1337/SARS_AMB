import React, { useState } from "react";
import {
  Alert,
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
  Avatar,
  Fade,
  Backdrop,
} from "@mui/material";
import {
  Add,
  Search,
  Visibility,
  Close,
  DirectionsCar,
  LocalHospital,
  CheckCircle,
  Build,
  LocationOn,
  Phone,
} from "@mui/icons-material";

import { Link } from "react-router-dom";
import OperationsMap from "../components/OperationsMap";
import { ambulanceAPI, authAPI } from "../services/api";
import { accountError } from "../services/auth";
import { fleetColors, formatETA, useFleet, vehiclePin } from "../services/fleet";
import { geocodePickup } from "../services/tomtom";

const Ambulances = () => {
  const { fleet, error, refresh } = useFleet();
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [driverEmail, setDriverEmail] = useState("");
  const [assignmentMessage, setAssignmentMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [newAmbulanceModalOpen, setNewAmbulanceModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const ambulances = fleet.map((ambulance) => ({
    ...ambulance,
    vehicleNumber: ambulance.vehicle_number,
    location: ambulance.current_location,
    crew: ambulance.crew ?? [],
    currentEmergency: ambulance.journey?.emergency_id,
    eta: ambulance.journey ? formatETA(ambulance.journey.seconds_remaining) : null,
  }));
  const selectedAmbulance = ambulances.find(({ id }) => id === selectedId);
  const query = searchQuery.trim().toLowerCase();
  const filteredAmbulances = ambulances.filter((ambulance) =>
    [ambulance.id, ambulance.vehicleNumber, ambulance.type, ambulance.driver.name].some((value) => value.toLowerCase().includes(query)) &&
    (statusFilter === "all" || ambulance.status === statusFilter) &&
    (typeFilter === "all" || ambulance.type === typeFilter)
  );

  const handleViewAmbulance = ({ id }) => {
    setSelectedId(id);
    setDriverEmail("");
    setAssignmentMessage("");
    setDetailModalOpen(true);
  };

  const linkDriver = async (event) => {
    event.preventDefault();
    setSaving(true);
    setAssignmentMessage("");
    try {
      const driver = await authAPI.assignDriver(driverEmail, selectedId);
      setAssignmentMessage({ success: true, text: `${driver.name} is linked to ${selectedId}.` });
      setDriverEmail("");
    } catch (error) {
      setAssignmentMessage({ success: false, text: accountError(error) });
    } finally {
      setSaving(false);
    }
  };

  const returnToService = async () => {
    setSaving(true);
    setActionError("");
    try {
      await ambulanceAPI.updateStatus(selectedId, "available");
      await refresh();
    } catch (error) {
      setActionError(typeof error.response?.data?.detail === "string" ? error.response.data.detail : error.message);
    } finally {
      setSaving(false);
    }
  };

  const getStatusColor = (status) => fleetColors[status] ?? "#606771";
  const getStatusChipColor = (status) => {
    const colors = {
      available: "success",
      en_route: "primary",
      at_scene: "warning",
      maintenance: "default",
      out_of_service: "error",
    };
    return colors[status] || "default";
  };

  const getStatusText = (status) => {
    const statusMap = {
      available: "Available",
      en_route: "En Route",
      at_scene: "At Scene",
      maintenance: "Maintenance",
      out_of_service: "Out of Service",
    };
    return statusMap[status] || status;
  };

  const getCounts = () => {
    return {
      total: ambulances.length,
      available: ambulances.filter((a) => a.status === "available").length,
      active: ambulances.filter(
        (a) => a.status === "en_route" || a.status === "at_scene"
      ).length,
      maintenance: ambulances.filter(
        (a) => a.status === "maintenance" || a.status === "out_of_service"
      ).length,
    };
  };

  const counts = getCounts();

  const handleCreateAmbulance = async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name) => String(data.get(name) ?? "").trim();
    const phone = field("phone").replace(/[\s()-]/g, "");
    setActionError("");
    if (!/^\+[1-9][0-9]{6,14}$/.test(phone)) {
      setActionError("Enter a driver phone number with its country code.");
      return;
    }
    setSaving(true);
    try {
      const location = await geocodePickup(field("location"));
      await ambulanceAPI.createAmbulance({
        vehicle_number: field("vehicle_number"), type: field("type"), status: field("status"),
        driver: { name: field("driver"), phone }, current_location: location,
        equipment: field("equipment").split(",").map((item) => item.trim()).filter(Boolean),
      });
      await refresh();
      setNewAmbulanceModalOpen(false);
    } catch (error) {
      setActionError(typeof error.response?.data?.detail === "string" ? error.response.data.detail : error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ minWidth: 0 }}>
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
              Ambulance Fleet
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Manage and monitor all ambulance units
            </Typography>
          </Box>
          <Button
            variant="contained"
            color="primary"
            startIcon={<Add />}
            onClick={() => setNewAmbulanceModalOpen(true)}
          >
            Add Ambulance
          </Button>
        </Box>

        {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
        {!newAmbulanceModalOpen && actionError && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}

        {/* Quick Stats */}
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 6, md: 3 }}>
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
                  <DirectionsCar sx={{ color: "info.main" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold">
                    {counts.total}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Total Fleet
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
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
                    {counts.available}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Available
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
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
                  <LocalHospital sx={{ color: "warning.main" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold" color="warning.main">
                    {counts.active}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Active
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)" }}>
              <Box display="flex" alignItems="center">
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    bgcolor: "var(--app-raised)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    mr: 2,
                  }}
                >
                  <Build sx={{ color: "var(--app-muted)" }} />
                </Box>
                <Box>
                  <Typography variant="h5" fontWeight="bold" color="text.secondary">
                    {counts.maintenance}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Maintenance
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
        </Grid>

        {/* Fleet Map */}
        <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)", mb: 3 }}>
          <Typography variant="h6" fontWeight={600} gutterBottom>
            Fleet Location Map
          </Typography>
          <OperationsMap label="Fleet location map" points={filteredAmbulances.map(vehiclePin)} height={400} />
        </Paper>

        {/* Filters */}
        <Paper elevation={0} sx={{ p: 2, border: "1px solid var(--app-border)", mb: 3 }}>
          <Box display="flex" gap={2} flexWrap="wrap">
            <TextField
              size="small"
              placeholder="Search ambulances..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search fontSize="small" />
                  </InputAdornment>
                ),
              }}
              sx={{ minWidth: 250 }}
            />
            <FormControl size="small" sx={{ minWidth: 150 }}>
              <InputLabel>Status</InputLabel>
              <Select
                value={statusFilter}
                label="Status"
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <MenuItem value="all">All Status</MenuItem>
                <MenuItem value="available">Available</MenuItem>
                <MenuItem value="en_route">En Route</MenuItem>
                <MenuItem value="at_scene">At Scene</MenuItem>
                <MenuItem value="maintenance">Maintenance</MenuItem>
                <MenuItem value="out_of_service">Out of Service</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Type</InputLabel>
              <Select
                value={typeFilter}
                label="Type"
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <MenuItem value="all">All Types</MenuItem>
                <MenuItem value="Advanced Life Support">
                  Advanced Life Support
                </MenuItem>
                <MenuItem value="Basic Life Support">
                  Basic Life Support
                </MenuItem>
                <MenuItem value="Patient Transport">Patient Transport</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </Paper>

        {/* Ambulance Table */}
        <Paper
          elevation={0}
          sx={{ border: "1px solid var(--app-border)", overflow: "hidden" }}
        >
          <TableContainer>
            <Table>
              <TableHead sx={{ bgcolor: "var(--app-raised)" }}>
                <TableRow>
                  <TableCell>Ambulance ID</TableCell>
                  <TableCell>Vehicle Number</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Driver</TableCell>
                  <TableCell>Location</TableCell>
                  <TableCell>Current Emergency</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredAmbulances.map((ambulance) => (
                  <TableRow key={ambulance.id} hover>
                    <TableCell>
                      <Box display="flex" alignItems="center">
                        <Avatar
                          sx={{
                            width: 32,
                            height: 32,
                            mr: 1,
                            bgcolor: getStatusColor(ambulance.status),
                          }}
                        >
                          <DirectionsCar sx={{ fontSize: 18 }} />
                        </Avatar>
                        <Typography variant="body2" fontWeight={600}>
                          {ambulance.id}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {ambulance.vehicleNumber}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{ambulance.type}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={getStatusText(ambulance.status)}
                        size="small"
                        color={getStatusChipColor(ambulance.status)}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {ambulance.driver.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {ambulance.driver.phone}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ maxWidth: 200 }}>
                        {ambulance.location.address}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {ambulance.currentEmergency ? (
                        <>
                          <Chip label={ambulance.currentEmergency} size="small" color="error" />
                          {ambulance.status === "en_route" && <Typography variant="caption" display="block">Pickup ETA {ambulance.eta}</Typography>}
                        </>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          None
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Box display="flex" gap={1}>
                        <IconButton
                          size="small"
                          color="primary"
                          onClick={() => handleViewAmbulance(ambulance)}
                        >
                          <Visibility fontSize="small" />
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
              Showing {filteredAmbulances.length} of {ambulances.length}{" "}
              ambulances
            </Typography>
          </Box>
        </Paper>

        {/* Ambulance Detail Modal */}
        <Modal
          open={detailModalOpen}
          onClose={() => setDetailModalOpen(false)}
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
                width: { xs: "90%", sm: 700 },
                maxHeight: "90vh",
                overflow: "auto",
                bgcolor: "background.paper",
                borderRadius: 2,
                boxShadow: 24,
              }}
            >
              {selectedAmbulance && (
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
                      Ambulance Details
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() => setDetailModalOpen(false)}
                    >
                      <Close />
                    </IconButton>
                  </Box>
                  <Box sx={{ p: 3 }}>
                    <Box
                      display="flex"
                      justifyContent="space-between"
                      alignItems="start"
                      mb={3}
                    >
                      <Box>
                        <Typography variant="h5" fontWeight={600}>
                          {selectedAmbulance.id}
                        </Typography>
                        <Typography variant="body1" color="text.secondary">
                          {selectedAmbulance.vehicleNumber}
                        </Typography>
                      </Box>
                      <Chip
                        label={getStatusText(selectedAmbulance.status)}
                        color={getStatusChipColor(selectedAmbulance.status)}
                      />
                    </Box>

                    <Grid container spacing={3} mb={3}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Card sx={{ bgcolor: "var(--app-raised)" }}>
                          <CardContent>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              TYPE
                            </Typography>
                            <Typography variant="body1" fontWeight={500}>
                              {selectedAmbulance.type}
                            </Typography>
                          </CardContent>
                        </Card>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Card sx={{ bgcolor: "var(--app-raised)" }}>
                          <CardContent>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              TOTAL TRIPS
                            </Typography>
                            <Typography variant="body1" fontWeight={500}>
                              {selectedAmbulance.totalTrips ?? "—"}
                            </Typography>
                          </CardContent>
                        </Card>
                      </Grid>
                    </Grid>

                    <Box mb={3}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={600}
                        gutterBottom
                      >
                        Current Location
                      </Typography>
                      <Box
                        display="flex"
                        alignItems="start"
                        sx={{ p: 2, bgcolor: "var(--app-raised)", borderRadius: 1 }}
                      >
                        <LocationOn sx={{ color: "var(--app-muted)", mr: 1, mt: 0.5 }} />
                        <Box>
                          <Typography variant="body2">{selectedAmbulance.location.address}</Typography>
                          <Typography variant="caption" color="text.secondary">{selectedAmbulance.location.latitude.toFixed(5)}, {selectedAmbulance.location.longitude.toFixed(5)}</Typography>
                        </Box>
                      </Box>
                    </Box>

                    <Box mb={3}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={600}
                        gutterBottom
                      >
                        Driver Information
                      </Typography>
                      <Card sx={{ bgcolor: "var(--app-raised)" }}>
                        <CardContent>
                          <Box display="flex" alignItems="center" mb={1}>
                            <Avatar
                              sx={{
                                width: 40,
                                height: 40,
                                mr: 2,
                                bgcolor: "info.main",
                              }}
                            >
                              {selectedAmbulance.driver.name.charAt(0)}
                            </Avatar>
                            <Box>
                              <Typography variant="body1" fontWeight={500}>
                                {selectedAmbulance.driver.name}
                              </Typography>
                              <Box display="flex" alignItems="center">
                                <Phone
                                  sx={{
                                    fontSize: 14,
                                    mr: 0.5,
                                    color: "var(--app-muted)",
                                  }}
                                />
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                >
                                  {selectedAmbulance.driver.phone}
                                </Typography>
                              </Box>
                            </Box>
                          </Box>
                        </CardContent>
                      </Card>
                    </Box>

                    {selectedAmbulance.crew &&
                      selectedAmbulance.crew.length > 0 && (
                        <Box mb={3}>
                          <Typography
                            variant="subtitle2"
                            fontWeight={600}
                            gutterBottom
                          >
                            Crew Members ({selectedAmbulance.crew.length})
                          </Typography>
                          <Grid container spacing={1}>
                            {selectedAmbulance.crew.map((member, index) => (
                              <Grid size={{ xs: 12, sm: 6 }} key={index}>
                                <Card sx={{ bgcolor: "var(--app-raised)" }}>
                                  <CardContent sx={{ py: 1.5 }}>
                                    <Typography
                                      variant="body2"
                                      fontWeight={500}
                                    >
                                      {member.name}
                                    </Typography>
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                    >
                                      {member.role}
                                    </Typography>
                                  </CardContent>
                                </Card>
                              </Grid>
                            ))}
                          </Grid>
                        </Box>
                      )}

                    <Box mb={3}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={600}
                        gutterBottom
                      >
                        Equipment
                      </Typography>
                      <Box display="flex" flexWrap="wrap" gap={1}>
                        {selectedAmbulance.equipment.map((item, index) => (
                          <Chip
                            key={index}
                            label={item}
                            size="small"
                            color="primary"
                            variant="outlined"
                          />
                        ))}
                      </Box>
                    </Box>

                    <Box mb={3}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={600}
                        gutterBottom
                      >
                        Maintenance
                      </Typography>
                      <Grid container spacing={2}>
                        <Grid size={{ xs: 6 }}>
                          <Box
                            sx={{ p: 1.5, bgcolor: "var(--app-raised)", borderRadius: 1 }}
                          >
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              Last Service
                            </Typography>
                            <Typography variant="body2" fontWeight={500}>
                              {selectedAmbulance.lastMaintenance ? new Date(selectedAmbulance.lastMaintenance).toLocaleDateString() : "—"}
                            </Typography>
                          </Box>
                        </Grid>
                        <Grid size={{ xs: 6 }}>
                          <Box
                            sx={{ p: 1.5, bgcolor: "var(--app-raised)", borderRadius: 1 }}
                          >
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              Next Service
                            </Typography>
                            <Typography variant="body2" fontWeight={500}>
                              {selectedAmbulance.nextMaintenance ? new Date(selectedAmbulance.nextMaintenance).toLocaleDateString() : "—"}
                            </Typography>
                          </Box>
                        </Grid>
                      </Grid>
                    </Box>

                    <Box component="form" onSubmit={linkDriver} sx={{ mb: 3 }}>
                      <Typography variant="subtitle2" fontWeight={600}>Driver account</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Link a registered driver to this ambulance. Linking replaces the current account assignment.</Typography>
                      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <TextField label="Driver account email" type="email" size="small" value={driverEmail}
                          onChange={(event) => setDriverEmail(event.target.value)} required sx={{ flexGrow: 1 }} />
                        <Button type="submit" variant="outlined" disabled={saving}>Link driver account</Button>
                      </Box>
                      {assignmentMessage && <Alert severity={assignmentMessage.success ? 'success' : 'error'} sx={{ mt: 1 }}>{assignmentMessage.text}</Alert>}
                    </Box>
                    {selectedAmbulance.currentEmergency && (
                      <Box
                        sx={{
                          p: 2,
                          bgcolor: "warning.soft",
                          border: 1,
                          borderColor: "divider",
                          borderRadius: 1,
                        }}
                      >
                        <Typography
                          variant="subtitle2"
                          fontWeight={600}
                          color="warning.main"
                          gutterBottom
                        >
                          Active Emergency
                        </Typography>
                        <Typography variant="body2" color="warning.main">
                          Currently responding to{" "}
                          {selectedAmbulance.currentEmergency}
                        </Typography>
                        {selectedAmbulance.eta && (
                          <Typography variant="caption" color="warning.main">
                            ETA: {selectedAmbulance.eta}
                          </Typography>
                        )}
                      </Box>
                    )}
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
                    <Button
                      variant="outlined"
                      onClick={() => setDetailModalOpen(false)}
                    >
                      Close
                    </Button>
                    {selectedAmbulance.journey && <Button component={Link} to={`/live-tracking/${selectedAmbulance.journey.dispatch_id}`}>View route</Button>}
                    {selectedAmbulance.status === "at_scene" && (
                      <Button variant="contained" onClick={returnToService} disabled={saving}>Return to service</Button>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Fade>
        </Modal>

        {/* New Ambulance Modal */}
        <Modal
          open={newAmbulanceModalOpen}
          onClose={() => setNewAmbulanceModalOpen(false)}
          closeAfterTransition
          BackdropComponent={Backdrop}
          BackdropProps={{ timeout: 500 }}
        >
          <Fade in={newAmbulanceModalOpen}>
            <Box component="form" onSubmit={handleCreateAmbulance}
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
                  Add New Ambulance
                </Typography>
                <IconButton
                  size="small"
                  onClick={() => setNewAmbulanceModalOpen(false)}
                >
                  <Close />
                </IconButton>
              </Box>
              <Box sx={{ p: 3 }}>
                {actionError && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Vehicle Number" name="vehicle_number" required
                      placeholder="DL-01-XX-0000"
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Ambulance Type</InputLabel>
                      <Select label="Ambulance Type" name="type" defaultValue="" required>
                        <MenuItem value="Advanced Life Support">
                          Advanced Life Support
                        </MenuItem>
                        <MenuItem value="Basic Life Support">
                          Basic Life Support
                        </MenuItem>
                        <MenuItem value="Patient Transport">
                          Patient Transport
                        </MenuItem>
                        <MenuItem value="Neonatal">Neonatal</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField fullWidth size="small" label="Driver Name" name="driver" required />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Driver Phone" name="phone" required
                      placeholder="+91-XXXXXXXXXX"
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Current Location" name="location" required
                      placeholder="Hospital name or address"
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Status</InputLabel>
                      <Select label="Status" name="status" defaultValue="available">
                        <MenuItem value="available">Available</MenuItem>
                        <MenuItem value="maintenance">Maintenance</MenuItem>
                        <MenuItem value="out_of_service">
                          Out of Service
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
                      label="Equipment List" name="equipment"
                      placeholder="Defibrillator, Oxygen, Stretcher..."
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
                  justifyContent: "flex-end",
                  gap: 1,
                }}
              >
                <Button
                  variant="outlined"
                  onClick={() => setNewAmbulanceModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="contained"
                  color="primary"
                  type="submit" disabled={saving}
                >
                  Add Ambulance
                </Button>
              </Box>
            </Box>
          </Fade>
        </Modal>
    </Box>
  );
};

export default Ambulances;

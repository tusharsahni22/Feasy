import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ScanLine,
  CheckCircle2,
  AlertTriangle,
  Clock,
  UserCheck,
  Calendar,
  Search,
  RefreshCw,
  LogOut,
  Users,
  CheckSquare,
  XSquare,
  Plus,
  QrCode,
  Printer,
  ExternalLink,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import Modal from '../components/ui/Modal.jsx';
import Field from '../components/ui/Field.jsx';
import { AttendanceAPI, StudentsAPI } from '../api/endpoints.js';
import { formatDate, formatTime, istToday, istTimeInput } from '../lib/format.js';
import { useSettings } from '../context/SettingsContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import ErrorState from './ErrorState.jsx';
import { lockedFeature } from '../lib/featureGate.js';
import { UpgradeModal } from '../components/layout/FeatureGate.jsx';

// Business day/clock are IST, not the device timezone.
const getTodayString = istToday;
const getCurrentTimeString = istTimeInput;

export default function Attendance() {
  const { labels, settings } = useSettings();
  const { tenant, user } = useAuth();
  const [activeTab, setActiveTab] = useState('scanner'); // 'scanner' | 'roster' | 'manual'
  const [selectedDate, setSelectedDate] = useState(getTodayString());
  const [scanCode, setScanCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [lastScanResult, setLastScanResult] = useState(null);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [markingId, setMarkingId] = useState(null);

  // Desk QR Code Printable Poster state
  const [showDeskQr, setShowDeskQr] = useState(false);
  const [upgrade, setUpgrade] = useState(null);
  const qrLocked = lockedFeature(tenant, user, 'qrAttendance') || lockedFeature(tenant, user, 'gpsCheckin');
  const openDeskQr = () => (qrLocked ? setUpgrade(qrLocked) : setShowDeskQr(true));

  // Manual Check-In Modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    studentId: '',
    checkInTime: getCurrentTimeString(),
    checkOutTime: '',
    notes: '',
  });

  const inputRef = useRef(null);

  useEffect(() => {
    loadData();
    if (activeTab === 'scanner') {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [selectedDate, activeTab]);

  async function loadData() {
    setLoading(true);
    setLoadError(null);
    try {
      const [attRes, stuRes] = await Promise.all([
        AttendanceAPI.list({ date: selectedDate }),
        StudentsAPI.list(),
      ]);
      setAttendanceLogs(attRes.records || []);
      setStudents(stuRes || []);
    } catch (err) {
      setLoadError(err);
      toast.error('Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }

  async function handleScan(e) {
    e.preventDefault();
    if (!scanCode.trim()) return;

    setScanning(true);
    try {
      const res = await AttendanceAPI.scan({ code: scanCode.trim(), method: 'barcode' });
      setLastScanResult(res);
      if (res.action === 'checked_in') {
        toast.success(`Check-In: ${res.student.name} at ${formatTime(new Date())}`);
      } else if (res.action === 'checked_out') {
        toast.success(`Check-Out: ${res.student.name} at ${formatTime(new Date())}`);
      } else {
        toast(res.message);
      }
      setScanCode('');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Scan failed');
    } finally {
      setScanning(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }

  // Quick 1-Click Check-In from Roster
  async function quickCheckIn(student) {
    setMarkingId(student._id);
    try {
      const res = await AttendanceAPI.scan({ code: student.barcode || student._id, method: 'manual' });
      toast.success(`${student.name} checked in!`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Check-in failed');
    } finally {
      setMarkingId(null);
    }
  }

  // Quick 1-Click Check-Out from Active Logs
  async function quickCheckOut(log) {
    setMarkingId(log._id);
    try {
      await AttendanceAPI.checkOut(log._id, { checkOut: new Date() });
      toast.success(`${log.studentId?.name || 'Member'} checked out!`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Check-out failed');
    } finally {
      setMarkingId(null);
    }
  }

  // Mark all unrecorded students as present or custom time
  async function markAllPresent() {
    if (!window.confirm(`Mark all ${students.length} students as Present for ${selectedDate}?`)) return;
    setLoading(true);
    try {
      const defaultCheckIn = new Date(`${selectedDate}T09:00:00+05:30`);
      const defaultCheckOut = new Date(`${selectedDate}T17:00:00+05:30`);
      const entries = students.map((s) => ({
        studentId: s._id,
        status: 'present',
        checkIn: defaultCheckIn,
        checkOut: defaultCheckOut,
      }));
      await AttendanceAPI.bulk({ entries, date: selectedDate });
      toast.success(`Marked all ${students.length} students present!`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Bulk mark failed');
    } finally {
      setLoading(false);
    }
  }

  // Submit custom manual modal
  async function submitManual(e) {
    e.preventDefault();
    if (!manualForm.studentId) {
      toast.error('Select a member');
      return;
    }

    try {
      const inDate = new Date(`${selectedDate}T${manualForm.checkInTime || '09:00'}:00+05:30`);
      const outDate = manualForm.checkOutTime
        ? new Date(`${selectedDate}T${manualForm.checkOutTime}:00+05:30`)
        : undefined;

      await AttendanceAPI.manual({
        studentId: manualForm.studentId,
        date: selectedDate,
        checkIn: inDate,
        checkOut: outDate,
        notes: manualForm.notes,
      });

      toast.success('Attendance recorded');
      setShowManualModal(false);
      setManualForm({
        studentId: '',
        checkInTime: getCurrentTimeString(),
        checkOutTime: '',
        notes: '',
      });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to save');
    }
  }

  const activeInFacility = attendanceLogs.filter((l) => !l.checkOut);

  return (
    <div className="stack" style={{ gap: 24 }}>
      {loadError && !loading && (
        <ErrorState title="Attendance couldn’t load" error={loadError} onRetry={loadData} />
      )}
      <div className="page-head">
        <div>
          <div className="eyebrow">Smart Access &amp; Operations</div>
          <p>
            Track in/out times, calculate duration, scan barcodes, or manage complete daily attendance rosters.
          </p>
        </div>
        <div className="hstack wrap" style={{ gap: 10 }}>
          <div className="hstack" style={{ gap: 6, background: 'var(--bg-elevated)', padding: '6px 10px', borderRadius: 8 }}>
            <Calendar size={16} color="var(--text-dim)" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--text-high)',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            />
          </div>
          <Button
            variant="primary"
            icon={QrCode}
            onClick={openDeskQr}
            style={{ background: 'linear-gradient(135deg, #2dd4bf 0%, #34d399 100%)', color: '#fff', border: 'none' }}
          >
            Desk QR Poster
          </Button>
          <Button variant="ghost" icon={Plus} onClick={() => setShowManualModal(true)}>
            Record Manual Time
          </Button>
          <Button variant="ghost" icon={RefreshCw} onClick={loadData} disabled={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="hstack wrap" style={{ gap: 8, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
        <button
          onClick={() => setActiveTab('scanner')}
          className={`btn ${activeTab === 'scanner' ? 'btn-primary' : 'btn-subtle'}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <ScanLine size={16} /> Barcode Scanner
        </button>
        <button
          onClick={() => setActiveTab('roster')}
          className={`btn ${activeTab === 'roster' ? 'btn-primary' : 'btn-subtle'}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Users size={16} /> Full {labels.memberPlural} Roster ({students.length})
        </button>
      </div>

      {activeTab === 'scanner' && (
        <div className="grid dash-cols">
          {/* Scanner / Reception Quick Check Card */}
          <Card
            title="Desk Scanner & Quick Check-In"
            subtitle="USB Barcode Gun, RFID, or Member Search"
            actions={
              <Button
                variant="subtle"
                size="sm"
                icon={QrCode}
                onClick={openDeskQr}
              >
                Print Desk QR
              </Button>
            }
          >
            <form onSubmit={handleScan} style={{ marginBottom: 16 }}>
              <div className="scan-form-row" style={{ display: 'flex', gap: 10 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    ref={inputRef}
                    className="input"
                    style={{
                      fontSize: 16,
                      padding: '12px 14px',
                      fontFamily: 'monospace',
                    }}
                    placeholder={`Enter ${labels.memberSingular.toLowerCase()} phone, ID or barcode (e.g. 9876543210 / MBR-123456)`}
                    value={scanCode}
                    onChange={(e) => setScanCode(e.target.value)}
                    autoFocus
                  />
                </div>
                <Button
                  variant="primary"
                  type="submit"
                  icon={ScanLine}
                  disabled={scanning || !scanCode.trim()}
                >
                  {scanning ? '...' : 'Check In / Out'}
                </Button>
              </div>
            </form>

            {/* Zero Hardware Banner Callout */}
            <div
              className="banner-responsive"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                borderRadius: 10,
                background: 'rgba(45,212,191, 0.08)',
                border: '1px solid rgba(45,212,191, 0.25)',
                marginBottom: 16,
              }}
            >
              <div className="hstack" style={{ gap: 10 }}>
                <QrCode size={24} color="#34d399" />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-high)' }}>
                    Zero Hardware Setup Active
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                    Students can scan the Desk QR code using their own smartphone camera.
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon={Printer}
                onClick={openDeskQr}
              >
                Poster
              </Button>
            </div>

            {lastScanResult && (
              <div
                style={{
                  background:
                    lastScanResult.action === 'checked_in'
                      ? 'rgba(45,212,191, 0.08)'
                      : 'rgba(56,189,248, 0.08)',
                  border:
                    lastScanResult.action === 'checked_in'
                      ? '1px solid rgba(45,212,191, 0.3)'
                      : '1px solid rgba(56,189,248, 0.3)',
                  borderRadius: 12,
                  padding: 16,
                  marginTop: 8,
                }}
              >
                <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                  <div className="hstack" style={{ gap: 8 }}>
                    <CheckCircle2
                      size={20}
                      color={lastScanResult.action === 'checked_in' ? '#34d399' : '#38bdf8'}
                    />
                    {lastScanResult.student?._id
                        ? <Link to={`/students/${lastScanResult.student._id}`} className="link"><strong style={{ fontSize: 16 }}>{lastScanResult.student.name}</strong></Link>
                        : <strong style={{ fontSize: 16 }}>{lastScanResult.student?.name}</strong>}
                  </div>
                  <Badge tone={lastScanResult.action === 'checked_in' ? 'emerald' : 'sky'}>
                    {lastScanResult.action === 'checked_in' ? 'CHECKED IN' : 'CHECKED OUT'}
                  </Badge>
                </div>

                <div className="grid grid-4" style={{ gap: 8, fontSize: 13 }}>
                  <div>
                    <span style={{ color: 'var(--text-faint)' }}>Shift:</span>{' '}
                    <strong>{lastScanResult.student?.shiftTiming || 'General'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-faint)' }}>Blood Group:</span>{' '}
                    <strong>{lastScanResult.student?.bloodGroup || 'Unknown'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-faint)' }}>Time:</span>{' '}
                    <strong>{formatTime(new Date())}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-faint)' }}>Days Available:</span>{' '}
                    {lastScanResult.isExpired ? (
                      <span style={{ color: '#fb7185', fontWeight: 700 }}>Expired</span>
                    ) : (
                      <strong style={{ color: (lastScanResult.student?.remainingDays ?? lastScanResult.remainingDays ?? 0) <= 7 ? '#fbbf24' : '#34d399', fontSize: 14 }}>
                        {lastScanResult.student?.remainingDays ?? lastScanResult.remainingDays ?? 0} days
                      </strong>
                    )}
                  </div>
                </div>

                {lastScanResult.isExpired ? (
                  <div className="callout warn" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <AlertTriangle size={16} />
                    <span>
                      Membership expired on {formatDate(lastScanResult.student?.subscriptionEnd)}! Collect renewal.
                    </span>
                  </div>
                ) : (lastScanResult.student?.remainingDays ?? lastScanResult.remainingDays ?? 0) <= 7 ? (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: 'rgba(251,191,36, 0.1)',
                      border: '1px solid rgba(251,191,36, 0.3)',
                      color: '#fbbf24',
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <AlertTriangle size={15} />
                    <span>
                      Membership expiring soon ({lastScanResult.student?.remainingDays ?? lastScanResult.remainingDays} days left until {formatDate(lastScanResult.student?.subscriptionEnd)}).
                    </span>
                  </div>
                ) : null}
              </div>
            )}
          </Card>

          {/* Quick Stats Card */}
          <Card title="Live Facility Metrics" subtitle={`Occupancy & Daily Traffic`}>
            <div className="grid grid-2" style={{ gap: 14 }}>
              <div
                style={{
                  background: 'var(--bg-elevated)',
                  padding: 16,
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-dim)' }}>CURRENTLY INSIDE</span>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#34d399', display: 'inline-block' }} />
                </div>
                <div style={{ fontSize: 32, fontWeight: 800, color: '#34d399', lineHeight: 1 }}>
                  {activeInFacility.length}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>Active in facility now</div>
              </div>

              <div
                style={{
                  background: 'var(--bg-elevated)',
                  padding: 16,
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-dim)' }}>TOTAL CHECK-INS</span>
                  <UserCheck size={14} color="var(--text-dim)" />
                </div>
                <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--text-high)', lineHeight: 1 }}>
                  {attendanceLogs.length}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>Recorded today</div>
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-high)' }}>
                  Active Members ({activeInFacility.length})
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>1-Click Check Out</span>
              </div>

              {activeInFacility.length === 0 ? (
                <div style={{ padding: '16px 0', textAlign: 'center', color: 'var(--text-dim)', fontSize: 13 }}>
                  No members currently inside.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                  {activeInFacility.map((log) => (
                    <div
                      key={log._id}
                      className="hstack"
                      style={{
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: 'var(--bg-elevated)',
                        borderRadius: 8,
                        fontSize: 13,
                      }}
                    >
                      <div>
                        {log.studentId?._id
                          ? <Link to={`/students/${log.studentId._id}`} className="link"><strong>{log.studentId.name}</strong></Link>
                          : <strong>{log.studentId?.name || 'Member'}</strong>}
                        <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                          In: {formatTime(log.checkIn)}
                          {log.studentId?.shiftTiming ? ` · ${log.studentId.shiftTiming}` : ''}
                        </div>
                      </div>
                      <Button
                        variant="subtle"
                        size="sm"
                        icon={LogOut}
                        onClick={() => quickCheckOut(log)}
                        disabled={markingId === log._id}
                      >
                        Check Out
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Roster View: All Students with Time & Status */}
      {activeTab === 'roster' && (
        <Card
          title={`All ${labels.memberPlural} Daily Roster (${selectedDate})`}
          subtitle={`Check in any ${labels.memberSingular.toLowerCase()} directly, review in/out time stamps and total time spent`}
          actions={
            <Button variant="ghost" size="sm" icon={CheckSquare} onClick={markAllPresent}>
              Mark All Present
            </Button>
          }
        >
          <div className="table-scroll">
            <table className="tbl" style={{ '--tbl-min': '1080px' }}>
              <thead>
                <tr>
                  <th className="cell-nowrap">{labels.memberSingular}</th>
                  <th className="hide-lg cell-nowrap">Contact</th>
                  <th className="hide-lg cell-nowrap">Shift Timing</th>
                  <th>Days Left</th>
                  <th>Check-In Time</th>
                  <th>Check-Out Time</th>
                  <th className="hide-lg">Duration</th>
                  <th>Status</th>
                  <th className="right">Action</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => {
                  const log = attendanceLogs.find(
                    (l) => String(l.studentId?._id || l.studentId) === String(student._id)
                  );
                  const isPresent = Boolean(log);
                  const isInside = log && !log.checkOut;

                  // Compute membership days remaining
                  const now = new Date();
                  const subEnd = student.subscriptionEnd ? new Date(student.subscriptionEnd) : null;
                  const isExpired = subEnd ? subEnd < now : false;
                  const diffDays = subEnd ? Math.ceil((subEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : 0;
                  const daysLeft = isExpired ? 0 : Math.max(0, diffDays);

                  return (
                    <tr key={student._id}>
                      <td className="cell-main">
                        <Link to={`/students/${student._id}`} className="link"><strong>{student.name}</strong></Link>
                        <div style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-dim)' }}>
                          {student.barcode || student._id.slice(-6)}
                        </div>
                      </td>
                      <td className="hide-lg cell-nowrap" data-label="Contact">{student.parentPhone}</td>
                      <td className="hide-lg cell-ellipsis" data-label="Shift">{student.shiftTiming || 'General'}</td>
                      <td data-label="Days Left">
                        {isExpired ? (
                          <Badge tone="danger">Expired</Badge>
                        ) : daysLeft <= 7 ? (
                          <Badge tone="warn">{daysLeft}d left</Badge>
                        ) : (
                          <span style={{ fontWeight: 600, color: '#34d399' }}>{daysLeft}d</span>
                        )}
                      </td>
                      <td data-label="Check-In">
                        {log?.checkIn ? (
                          <span style={{ color: '#34d399', fontWeight: 600 }}>
                            {formatTime(log.checkIn)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-faint)' }}>—</span>
                        )}
                      </td>
                      <td data-label="Check-Out">
                        {log?.checkOut ? (
                          <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                            {formatTime(log.checkOut)}
                          </span>
                        ) : isInside ? (
                          <Badge tone="sky">Inside</Badge>
                        ) : (
                          <span style={{ color: 'var(--text-faint)' }}>—</span>
                        )}
                      </td>
                      <td className="hide-lg" data-label="Duration">
                        {log?.durationMinutes ? (
                          <span>{Math.floor(log.durationMinutes / 60)}h {log.durationMinutes % 60}m</span>
                        ) : isInside ? (
                          <span style={{ color: 'var(--text-dim)', fontStyle: 'italic' }}>Ongoing</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label="Status">
                        <Badge tone={isPresent ? (isInside ? 'sky' : 'emerald') : 'neutral'}>
                          {isPresent ? (isInside ? 'In Facility' : 'Present') : 'Not Checked In'}
                        </Badge>
                      </td>
                      <td data-label="Action" className="right cell-actions">
                        {!log ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => quickCheckIn(student)}
                            disabled={markingId === student._id}
                          >
                            Check In
                          </Button>
                        ) : isInside ? (
                          <Button
                            variant="subtle"
                            size="sm"
                            icon={LogOut}
                            onClick={() => quickCheckOut(log)}
                            disabled={markingId === log._id}
                          >
                            Check Out
                          </Button>
                        ) : (
                          <span style={{ fontSize: 12, color: '#34d399' }}>Completed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Today's Log Table (When Scanner Tab is Active) */}
      {activeTab === 'scanner' && (
        <Card title="Today's Access &amp; Time Log" subtitle="Timestamped check-in and check-out ledger">
          {loading ? (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <div className="spinner" />
            </div>
          ) : attendanceLogs.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-dim)' }}>
              No check-ins logged for {selectedDate}. Use the scanner above or record a manual time entry.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="tbl" style={{ '--tbl-min': '980px' }}>
                <thead>
                  <tr>
                    <th className="cell-nowrap">{labels.memberSingular}</th>
                    <th className="hide-lg cell-nowrap">Contact</th>
                    <th className="hide-lg cell-nowrap">Shift</th>
                    <th>Check In Time</th>
                    <th>Check Out Time</th>
                    <th className="hide-lg">Duration</th>
                    <th className="hide-lg">Method</th>
                    <th className="right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {attendanceLogs.map((log) => (
                    <tr key={log._id}>
                      <td className="cell-main">
                        {log.studentId?._id
                          ? <Link to={`/students/${log.studentId._id}`} className="link"><strong>{log.studentId.name}</strong></Link>
                          : <strong>{log.studentId?.name || 'Member'}</strong>}
                        <div style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-dim)' }}>
                          {log.studentId?.barcode || '—'}
                        </div>
                      </td>
                      <td className="hide-lg cell-nowrap" data-label="Contact">{log.studentId?.parentPhone || '—'}</td>
                      <td className="hide-lg cell-ellipsis" data-label="Shift">{log.studentId?.shiftTiming || 'General'}</td>
                      <td data-label="Check-In" style={{ color: '#34d399', fontWeight: 600 }}>
                        {formatTime(log.checkIn)}
                      </td>
                      <td data-label="Check-Out">
                        {log.checkOut ? (
                          <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                            {formatTime(log.checkOut)}
                          </span>
                        ) : (
                          <Badge tone="sky">Currently Inside</Badge>
                        )}
                      </td>
                      <td className="hide-lg" data-label="Duration">
                        {log.durationMinutes ? `${Math.floor(log.durationMinutes / 60)}h ${log.durationMinutes % 60}m` : '—'}
                      </td>
                      <td className="hide-lg" data-label="Method">
                        <Badge tone="neutral">{log.method}</Badge>
                      </td>
                      <td className="right cell-actions">
                        {!log.checkOut && (
                          <Button
                            variant="subtle"
                            size="sm"
                            icon={LogOut}
                            onClick={() => quickCheckOut(log)}
                            disabled={markingId === log._id}
                          >
                            Check Out
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Manual Attendance Record Modal */}
      {showManualModal && (
        <Modal
          title="Record Custom Attendance &amp; Time"
          onClose={() => setShowManualModal(false)}
          footer={
            <>
              <Button variant="subtle" onClick={() => setShowManualModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={submitManual}>
                Save Attendance Record
              </Button>
            </>
          }
        >
          <div className="form-grid">
            <Field label={`Select ${labels.memberSingular}`} className="full" htmlFor="fld-attendance-1">
              <select id="fld-attendance-1"
                className="select"
                value={manualForm.studentId}
                onChange={(e) => setManualForm({ ...manualForm, studentId: e.target.value })}
              >
                <option value="">Choose {labels.memberSingular.toLowerCase()}…</option>
                {students.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.parentPhone}) - {s.shiftTiming || 'General'}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Check-In Time" htmlFor="fld-attendance-2">
              <input id="fld-attendance-2"
                type="time"
                className="input"
                value={manualForm.checkInTime}
                onChange={(e) => setManualForm({ ...manualForm, checkInTime: e.target.value })}
              />
            </Field>

            <Field label="Check-Out Time (Optional)" htmlFor="fld-attendance-3">
              <input id="fld-attendance-3"
                type="time"
                className="input"
                value={manualForm.checkOutTime}
                onChange={(e) => setManualForm({ ...manualForm, checkOutTime: e.target.value })}
              />
            </Field>

            <Field label="Notes (optional)" className="full" htmlFor="fld-attendance-4">
              <input id="fld-attendance-4"
                className="input"
                placeholder="e.g. Late by 15 mins"
                value={manualForm.notes}
                onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
              />
            </Field>
          </div>
        </Modal>
      )}

      <UpgradeModal locked={upgrade} onClose={() => setUpgrade(null)} />
      {/* Desk QR Printable Poster Modal */}
      {showDeskQr && (
        <Modal
          title="Printable Entrance / Desk QR Poster"
          onClose={() => setShowDeskQr(false)}
          footer={
            <>
              <Button variant="subtle" onClick={() => setShowDeskQr(false)}>
                Close
              </Button>
              <Button
                variant="primary"
                icon={Printer}
                onClick={() => {
                  window.print();
                }}
              >
                Print Poster
              </Button>
            </>
          }
        >
          {(() => {
            const tenantSlug = tenant?.slug || 'alpha';
            const checkInUrl = `${window.location.origin}/checkin/${tenantSlug}`;
            const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(checkInUrl)}&margin=10`;

            return (
              <div
                id="desk-qr-printable"
                style={{
                  textAlign: 'center',
                  background: '#ffffff',
                  color: '#111827',
                  padding: '24px 16px',
                  borderRadius: 16,
                  border: '2px solid #e5e7eb',
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ textTransform: 'uppercase', letterSpacing: 2, fontSize: 13, fontWeight: 700, color: '#6d7cff', marginBottom: 6 }}>
                  {settings.instituteName || tenant?.name || 'Fitness & Learning Center'}
                </div>
                <h2 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 10px 0', color: '#111827' }}>
                  Self Attendance Station
                </h2>
                <p style={{ fontSize: 14, color: '#6b7280', margin: '0 0 24px 0' }}>
                  Scan with the TIC Members app to Check In / Check Out
                </p>

                <div
                  style={{
                    display: 'inline-block',
                    padding: 16,
                    background: '#fff',
                    borderRadius: 16,
                    boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
                    marginBottom: 20,
                  }}
                >
                  <img
                    src={qrImageUrl}
                    alt="Desk Check-In QR Code"
                    style={{ maxWidth: '100%', width: 220, height: 'auto', aspectRatio: '1/1', display: 'block', borderRadius: 8 }}
                  />
                </div>

                <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
                  📱 How it works:
                </div>
                <div style={{ fontSize: 12, color: '#6b7280', maxWidth: 300, margin: '0 auto 16px auto', lineHeight: 1.5 }}>
                  1. Open the TIC Members app and log in with your PIN.<br />
                  2. Tap the Scan QR tab at the bottom.<br />
                  3. Scan this QR code and allow location — attendance is marked!
                </div>

              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}

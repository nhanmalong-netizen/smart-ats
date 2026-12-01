
const isWordBoundary = (text: string, start: number, end: number): boolean => {
  const isWordChar = (ch: string) => /[\p{L}\p{N}_#+]/u.test(ch);
  if (start > 0 && isWordChar(text[start - 1])) return false;
  if (end < text.length && isWordChar(text[end])) return false;
  return true;
};

// Helper khoanh vùng & tô màu câu/từ khóa khi bấm "Định vị trong CV" (khớp linh hoạt cả khi CV bị xuống dòng)
function renderHighlightedCv(
  rawText: string,
  highlightKeyword: string | null,
  tone: 'error' | 'warning' | 'evidence'
) {
  if (!rawText) return null;
  if (!highlightKeyword || !highlightKeyword.trim()) {
    return (
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '13px', lineHeight: 1.65, color: '#1e293b', margin: 0 }}>
        {rawText}
      </pre>
    );
  }

  type Span = { start: number; end: number };
  const spans: Span[] = [];
  const lowerText = rawText.toLowerCase();
  const clean = highlightKeyword.replace(/^\.\.\.|\.\.\.$/g, '').trim();

  const escapeReg = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const collectFlexible = (phrase: string) => {
    const trimmed = phrase.trim();
    if (!trimmed || trimmed.length < 2) return;
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      // Khớp cụm từ/câu kể cả khi trong rawText có dấu xuống dòng (\n) giữa các từ
      const regex = new RegExp(words.map(escapeReg).join('\\s+'), 'gi');
      let m: RegExpExecArray | null;
      while ((m = regex.exec(rawText)) !== null) {
        spans.push({ start: m.index, end: m.index + m[0].length });
        if (trimmed.length > 18) break;
      }
      return;
    }

    const single = trimmed.toLowerCase();
    let from = 0;
    while (from < lowerText.length) {
      const idx = lowerText.indexOf(single, from);
      if (idx === -1) break;
      const end = idx + single.length;
      if (isWordBoundary(lowerText, idx, end)) {
        spans.push({ start: idx, end });
      }
      from = idx + Math.max(1, single.length);
    }
  };

  collectFlexible(clean);

  if (spans.length === 0) {
    return (
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '13px', lineHeight: 1.65, color: '#1e293b', margin: 0 }}>
        {rawText}
      </pre>
    );
  }

  const palette = {
    error: { bg: '#fee2e2', border: '#ef4444', text: '#991b1b' },
    warning: { bg: '#fef08a', border: '#eab308', text: '#854d0e' },
    evidence: { bg: '#bbf7d0', border: '#22c55e', text: '#14532d' }
  }[tone];

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach((sp, idx) => {
    if (sp.start > cursor) nodes.push(rawText.slice(cursor, sp.start));
    nodes.push(
      <mark
        key={`${sp.start}-${idx}`}
        id={idx === 0 ? 'cv-active-highlight-target' : undefined}
        style={{
          backgroundColor: palette.bg,
          color: palette.text,
          fontWeight: 800,
          padding: '2px 6px',
          borderRadius: '4px',
          border: `2px solid ${palette.border}`,
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          display: 'inline',
          margin: '1px 0'
        }}
      >
        {rawText.slice(sp.start, sp.end)}
      </mark>
    );
    cursor = sp.end;
  });
  if (cursor < rawText.length) nodes.push(rawText.slice(cursor));

  return (
    <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '13px', lineHeight: 1.65, color: '#1e293b', margin: 0 }}>
      {nodes}
    </pre>
  );
}

import React, { useState, useEffect, Component, type ErrorInfo, type ReactNode } from 'react';
import {
  Briefcase,
  UploadCloud,
  Award,
  AlertTriangle,
  FileText,
  Plus,
  RefreshCw,
  Eye,
  EyeOff,
  ShieldCheck,
  Users,
  LogOut,
  Mail,
  Download,
  Copy,
  ChevronRight,
  Info,
  Bell,
  Sun,
  Moon
} from 'lucide-react';

const API_BASE = (import.meta.env.VITE_API_BASE as string) || '';

const formatVNDateTime = (val?: string | null): string => {
  if (!val) return '—';
  const normalized = val.includes('T') ? val : val.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return val;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${hh}:${mm} - ${dd}/${mo}/${yyyy}`;
};

// ==============================================================================
// ERROR BOUNDARY (CHỐNG TRẮNG MÀN HÌNH DO RUNTIME EXCEPTION)
// ==============================================================================
interface ErrorBoundaryProps {
  children: ReactNode;
}
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Lỗi giao diện bị bắt bởi ErrorBoundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', padding: '24px' }}>
          <div style={{ maxWidth: '520px', width: '100%', background: '#fff', border: '1px solid #fecaca', borderRadius: '14px', padding: '28px', boxShadow: '0 10px 25px rgba(0,0,0,0.06)', textAlign: 'center' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#fee2e2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <AlertTriangle size={30} />
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#991b1b', marginBottom: '8px' }}>
              Đã xảy ra sự cố hiển thị dữ liệu
            </h2>
            <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '20px', lineHeight: 1.5 }}>
              Một thành phần dữ liệu chưa sẵn sàng hoặc kết nối bị gián đoạn. Bạn có thể tải lại trang hoặc đăng xuất để làm mới phiên làm việc.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.reload();
                }}
              >
                <RefreshCw size={16} /> Tải Lại Trang
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  localStorage.removeItem('smart_ats_user');
                  window.location.reload();
                }}
              >
                Đăng Xuất
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ==============================================================================
// TYPES & INTERFACES
// ==============================================================================
interface User {
  id: number;
  username: string;
  email: string;
  phone: string;
  full_name: string;
  role: 'admin' | 'hr' | 'candidate';
  is_system_admin: boolean;
  headline?: string;
  interests?: string;
  bio?: string;
}

interface Job {
  id: number;
  title: string;
  required_skills: string[];
  preferred_skills: string[];
  requirements_text: string;
  status: string;
  created_at?: string;
}

interface CandidateResult {
  eval_id?: number;
  candidate_code: string;
  candidate_name?: string;
  user_id?: number;
  original_filename?: string;
  raw_text?: string;
  evaluated_at?: string;
  decision_at?: string;
  submitted_at?: string;
  total_score_S: number;
  total_score_s?: number;
  score_s1?: number;
  score_s2?: number;
  score_s3?: number;
  full_result_json?: any;
  active_set?: string[];
  weights_applied?: {
    w1_required: number;
    w2_preferred: number;
    w3_semantic: number;
  };
  scores: {
    s1_required_skills: number;
    s2_preferred_skills: number;
    s3_semantic_match: number;
  };
  score_contributions?: {
    s1_contribution: number;
    s2_contribution: number;
    s3_contribution: number;
  };
  evidence_report?: any;
  detailed_warnings?: any[];
  warnings?: string[];
  status?: string;
}

// ==============================================================================
// MAIN COMPONENT
// ==============================================================================
function SmartAtsMain() {
  // ============================================================================
  // CÀI ĐẶT TÀI KHOẢN & HỒ SƠ CÁ NHÂN (PROFILE SETTINGS)
  // ============================================================================
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isSubmittingProfile, setIsSubmittingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    headline: '',
    interests: '',
    bio: '',
    new_password: ''
  });

  const handleOpenProfileModal = () => {
    if (!currentUser) return;
    setProfileForm({
      full_name: currentUser.full_name || '',
      email: currentUser.email || '',
      phone: currentUser.phone || '',
      headline: currentUser.headline || '',
      interests: currentUser.interests || '',
      bio: currentUser.bio || '',
      new_password: ''
    });
    setShowProfileModal(true);
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id) return;
    setIsSubmittingProfile(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser.id,
          full_name: profileForm.full_name.trim(),
          email: profileForm.email.trim(),
          phone: profileForm.phone.trim(),
          headline: profileForm.headline.trim() || null,
          interests: profileForm.interests.trim() || null,
          bio: profileForm.bio.trim() || null,
          new_password: profileForm.new_password.trim() || null
        })
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.detail || 'Cập nhật thông tin thất bại');
        return;
      }
      setCurrentUser(data.user);
      localStorage.setItem('smart_ats_user', JSON.stringify(data.user));
      setShowProfileModal(false);
      alert('🎉 Cập nhật thông tin tài khoản và hồ sơ thành công!');
    } catch {
      alert('Lỗi kết nối khi cập nhật thông tin tài khoản!');
    } finally {
      setIsSubmittingProfile(false);
    }
  };
  // ============================================================================
  // NOTIFICATION & LETTER DETAIL MODAL STATES (MỞ THẬT KHI NHẤP VÀO)
  // ============================================================================
  const [selectedNotif, setSelectedNotif] = useState<any | null>(null);
  const [selectedLetter, setSelectedLetter] = useState<any | null>(null);
  // ============================================================================
  // REALTIME 1 - N TOAST NOTIFICATION STATE
  // ============================================================================
  interface ToastNotification {
    id: string;
    type: 'success' | 'info' | 'warning';
    title: string;
    message: string;
    timestamp: string;
  }
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [loginTab, setLoginTab] = useState<'login' | 'register'>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('smart_ats_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const isDark = theme === 'dark';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('smart_ats_theme', theme);
    } catch {}
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const addToast = (title: string, message: string, type: 'success' | 'info' | 'warning' = 'info') => {
    const id = Date.now().toString() + Math.random().toString().slice(2, 6);
    setToasts((prev) => [
      ...prev,
      { id, title, message, type, timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5500);
  };

  // Authentication State
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('smart_ats_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Notifications & Pending Applications State
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [pendingApps, setPendingApps] = useState<any[]>([]);
  const [selectedPendingAppIds, setSelectedPendingAppIds] = useState<number[]>([]);
  const [isIngestingPending, setIsIngestingPending] = useState(false);
  const [candidateLetters, setCandidateLetters] = useState<any[]>([]);

  // Deep-Link Evidence & Highlighting State (Nhấp lỗi nhảy tới tô màu trong CV)
  const [activeHighlightText, setActiveHighlightText] = useState<string | null>(null);
  const [highlightTone, setHighlightTone] = useState<'error' | 'warning' | 'evidence'>('evidence');

  // Interview Letter Fields
  const [interviewTime, setInterviewTime] = useState('09:30 AM, Thứ Hai tuần tới');
  const [interviewLocation, setInterviewLocation] = useState('Phòng Phỏng Vấn Trực Tuyến Google Meet (Link sẽ gửi kèm lời mời)');

  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);
  const [regData, setRegData] = useState({ username: '', email: '', phone: '', password: '', full_name: '' });

  // Navigation State
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [activeTab, setActiveTab] = useState<'home' | 'stepper' | 'experiments' | 'users' | 'candidate_apply' | 'candidate_results' | 'candidate_mailbox'>('home');

  // Jobs State
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [taxonomy, setTaxonomy] = useState<any>(null);

  // Form tạo / sửa JD
  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobRequiredSkills, setJobRequiredSkills] = useState<string[]>(['java', 'spring_boot', 'mysql', 'git']);
  const [jobPreferredSkills, setJobPreferredSkills] = useState<string[]>(['docker', 'redis']);
  const [jobReqText, setJobReqText] = useState(
    'Xây dựng và phát triển RESTful API backend xử lý dữ liệu lớn bằng Java Spring Boot.\nThiết kế cơ sở dữ liệu quan hệ MySQL và tối ưu hóa truy vấn SQL.\nTriển khai xác thực và phân quyền người dùng JWT token.\nĐóng gói container Docker và quản lý mã nguồn Git.'
  );

  // Upload & Candidate State (HR)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [rankings, setRankings] = useState<CandidateResult[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateResult | null>(null);
  const [emailCandidate, setEmailCandidate] = useState<CandidateResult | null>(null);
  const [emailType, setEmailType] = useState<'invite' | 'reject'>('invite');
  const [customEmailText, setCustomEmailText] = useState('');
  const [viewingCvCandidate, setViewingCvCandidate] = useState<CandidateResult | null>(null);
  const [panelOrder, setPanelOrder] = useState<('xai' | 'cv')[]>([]);

  // Expert Accuracy Benchmark & Adaptive ML Self-Learning State
  const [benchmarkKey, setBenchmarkKey] = useState<'java_backend' | 'nodejs_python_backend'>('java_backend');
  const [accuracyReport, setAccuracyReport] = useState<any>(null);
  const [, setIsLoadingAccuracy] = useState(false);
  const [, setMlStatus] = useState<any>(null);
  const [collapsedLetterIds, setCollapsedLetterIds] = useState<number[]>([]);
  const [showRightPanel, setShowRightPanel] = useState(true);

  const fetchAccuracyReport = async (key: string = benchmarkKey) => {
    setIsLoadingAccuracy(true);
    try {
      const res = await fetch(`${API_BASE}/api/experiments/accuracy-report/${key}`);
      if (res.ok) {
        setAccuracyReport(await res.json());
      }
      const mlRes = await fetch(`${API_BASE}/api/ml/status`);
      if (mlRes.ok) {
        setMlStatus(await mlRes.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingAccuracy(false);
    }
  };

  const openXaiPanel = (c: CandidateResult) => {
    setSelectedCandidate(c);
    setPanelOrder((prev) => (prev.includes('xai') ? prev : [...prev, 'xai']));
  };

  useEffect(() => {
    if (activeTab === 'experiments') {
      fetchAccuracyReport(benchmarkKey);
      if (selectedJobId) {
        handleRunComparison();
      }
    }
  }, [activeTab, selectedJobId, benchmarkKey]);

  useEffect(() => {
    if (currentUser && currentUser.role !== 'candidate') {
      fetch(`${API_BASE}/api/ml/status`).then((r) => r.ok ? r.json() : null).then((d) => { if (d) setMlStatus(d); }).catch(() => {});
    }
  }, [currentUser]);

  const closeXaiPanel = () => {
    setSelectedCandidate(null);
    setPanelOrder((prev) => prev.filter((p) => p !== 'xai'));
  };

  const openCvPanel = (c: CandidateResult) => {
    setViewingCvCandidate(c);
    setPanelOrder((prev) => (prev.includes('cv') ? prev : [...prev, 'cv']));
  };

  const closeCvPanel = () => {
    setViewingCvCandidate(null);
    setPanelOrder((prev) => prev.filter((p) => p !== 'cv'));
  };

  // Candidate Self Application State
  const [candidateFile, setCandidateFile] = useState<File | null>(null);
  const [candidateTargetJobId, setCandidateTargetJobId] = useState<number | null>(null);
  const [myApplications, setMyApplications] = useState<any[]>([]);
  const [isApplying, setIsApplying] = useState(false);

  // Executive Stats State
  const [stats, setStats] = useState<any>(null);

  // Experiment Comparison State
  const [compData, setCompData] = useState<any>(null);
  const [, setIsComparing] = useState(false);

  // User Management State (Admin/BQT)
  const [usersList, setUsersList] = useState<User[]>([]);
  const [newUserRole, setNewUserRole] = useState<'hr' | 'candidate'>('hr');
  const [newUserData, setNewUserData] = useState({ username: '', email: '', phone: '', password: '', full_name: '' });

  // Initial load
  useEffect(() => {
    if (currentUser) {
      fetchJobs();
      fetchTaxonomy();
      if (currentUser.role === 'candidate') {
        setActiveTab('candidate_apply');
        fetchMyApplications(currentUser.id);
      } else if (currentUser.role === 'admin') {
        setActiveTab('users');
      } else {
        setActiveTab('home');
      }

      if (currentUser.role === 'admin') {
        fetchUsers();
      }
      fetchNotifications();
      if (currentUser.role === 'hr' || currentUser.role === 'admin') {
        fetchPendingApplications();
      }
      if (currentUser.role === 'candidate' && currentUser.id) {
        fetchCandidateLetters(currentUser.id);
      }
    }
  }, [currentUser]);

  // ============================================================================
  // REALTIME 1 - N SYNCHRONIZATION ENGINE (ĐỒNG BỘ TỨC THÌ ĐA THIẾT BỊ / ĐA TAB)
  // ============================================================================
  const lastUnreadNotifCountRef = React.useRef<number>(-1);
  const lastPendingCountRef = React.useRef<number>(-1);
  const lastLettersCountRef = React.useRef<number>(-1);
  const lastRankingsCountRef = React.useRef<number>(-1);

  useEffect(() => {
    if (!currentUser) return;

    // Thiết lập vòng lặp Realtime 1 - N ngầm mỗi 2.5 giây
    const realtimeTimer = setInterval(async () => {
      // 1. Đồng bộ Thông Báo Realtime cho người dùng hiện tại
      try {
        const notifRes = await fetch(`${API_BASE}/api/notifications?role=${currentUser.role}&user_id=${currentUser.id}`);
        if (notifRes.ok) {
          const notifs = await notifRes.json();
          const unread = (notifs || []).filter((n: any) => !n.is_read);
          if (lastUnreadNotifCountRef.current !== -1 && unread.length > lastUnreadNotifCountRef.current) {
            const latest = unread[0];
            addToast(latest?.title || '🔔 Thông Báo Mới', latest?.content || 'Bạn có thông báo mới trong hệ thống!', 'info');
          }
          lastUnreadNotifCountRef.current = unread.length;
          setNotifications(notifs || []);
        }
      } catch {}

      // 2. Nếu là HR hoặc Admin: Đồng bộ Realtime Đơn Ứng Tuyển Mới Nộp (Inbox) & Bảng Xếp Hạng
      if (currentUser.role === 'hr' || currentUser.role === 'admin') {
        try {
          const url = selectedJobId ? `${API_BASE}/api/hr/pending-applications?job_id=${selectedJobId}` : `${API_BASE}/api/hr/pending-applications`;
          const appRes = await fetch(url);
          if (appRes.ok) {
            const apps = await appRes.json();
            if (lastPendingCountRef.current !== -1 && apps.length > lastPendingCountRef.current) {
              const newApp = apps[0];
              addToast(
                '📄 Hồ Sơ Ứng Tuyển Mới Nộp',
                `Ứng viên ${newApp.candidate_code} vừa nộp hồ sơ [${newApp.original_filename}]!`,
                'success'
              );
            }
            lastPendingCountRef.current = apps.length;
            setPendingApps(apps || []);
          }
        } catch {}

        if (selectedJobId) {
          try {
            const rankRes = await fetch(`${API_BASE}/api/jobs/${selectedJobId}/rankings`);
            if (rankRes.ok) {
              const rData = await rankRes.json();
              if (lastRankingsCountRef.current !== -1 && rData.length !== lastRankingsCountRef.current) {
                fetchRankings(selectedJobId);
                fetchStats(selectedJobId);
              }
              lastRankingsCountRef.current = rData.length;
            }
          } catch {}
        }
      }

      // 3. Nếu là Ứng viên: Đồng bộ Realtime Thư Mời Phỏng Vấn & Kết Quả
      if (currentUser.role === 'candidate' && currentUser.id) {
        try {
          const letterRes = await fetch(`${API_BASE}/api/candidates/letters/${currentUser.id}`);
          if (letterRes.ok) {
            const letters = await letterRes.json();
            if (lastLettersCountRef.current !== -1 && letters.length > lastLettersCountRef.current) {
              const newLtr = letters[0];
              addToast(
                newLtr.letter_type === 'invite' ? '🎉 Thư Mời Phỏng Vấn' : '✉️ Thông Báo Kết Quả Tuyển Dụng',
                newLtr.title || 'Hội đồng Tuyển dụng vừa gửi thư tới bạn!',
                newLtr.letter_type === 'invite' ? 'success' : 'info'
              );
            }
            lastLettersCountRef.current = letters.length;
            setCandidateLetters(letters || []);
          }

          const myAppsRes = await fetch(`${API_BASE}/api/candidates/my-applications/${currentUser.id}`);
          if (myAppsRes.ok) {
            const mData = await myAppsRes.json();
            setMyApplications(mData || []);
          }
        } catch {}
      }

    }, 2500);

    return () => clearInterval(realtimeTimer);
  }, [currentUser, selectedJobId]);


  useEffect(() => {
    if (selectedJobId && (currentUser?.role === 'hr' || currentUser?.role === 'admin')) {
      fetchRankings(selectedJobId);
      fetchStats(selectedJobId);
    }
  }, [selectedJobId]);

  const handleHighlightInCv = (snippetOrKeyword: string, tone: 'error' | 'warning' | 'evidence') => {
    if (!snippetOrKeyword) return;
    setActiveHighlightText(snippetOrKeyword);
    setHighlightTone(tone);
    if (!panelOrder.includes('cv')) {
      if (selectedCandidate) {
        openCvPanel(selectedCandidate);
      }
    }
    setTimeout(() => {
      const el = document.getElementById('cv-active-highlight-target');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 200);
  };

  const fetchNotifications = async () => {
    if (!currentUser) return;
    try {
      const res = await fetch(`${API_BASE}/api/notifications?role=${currentUser.role}&user_id=${currentUser.id}`);
      if (res.ok) {
        const data = await res.json();
        setNotifications(data || []);
      }
    } catch (e) {
      console.error('Lỗi tải thông báo:', e);
    }
  };

  const markNotificationRead = async (id: number) => {
    try {
      await fetch(`${API_BASE}/api/notifications/${id}/read`, { method: 'PUT' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchPendingApplications = async () => {
    try {
      const url = selectedJobId ? `${API_BASE}/api/hr/pending-applications?job_id=${selectedJobId}` : `${API_BASE}/api/hr/pending-applications`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setPendingApps(data || []);
      }
    } catch (e) {
      console.error('Lỗi tải đơn chờ duyệt:', e);
    }
  };

  const fetchCandidateLetters = async (userId: number) => {
    try {
      const res = await fetch(`${API_BASE}/api/candidates/letters/${userId}`);
      if (res.ok) {
        const data = await res.json();
        setCandidateLetters(data || []);
      }
    } catch (e) {
      console.error('Lỗi tải thư ứng viên:', e);
    }
  };

  const handleBatchIngest = async (all: boolean) => {
    if (!all && selectedPendingAppIds.length === 0) {
      alert('Vui lòng chọn ít nhất một hồ sơ để nạp!');
      return;
    }
    setIsIngestingPending(true);
    try {
      const res = await fetch(`${API_BASE}/api/hr/batch-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          application_ids: all ? null : selectedPendingAppIds,
          all_pending: all,
          job_id: selectedJobId
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Lỗi nạp hồ sơ');
      alert(data.message || 'Nạp và đánh giá hồ sơ thành công!');
      setSelectedPendingAppIds([]);
      fetchPendingApplications();
      if (selectedJobId) fetchRankings(selectedJobId);
      setCurrentStep(3); // Chuyển qua bước 3 để xem bảng xếp hạng
    } catch (err: any) {
      alert(`Lỗi nạp hàng loạt: ${err.message}`);
    } finally {
      setIsIngestingPending(false);
    }
  };

  const openEmailModal = (c: CandidateResult) => {
    setEmailCandidate(c);
    const initialType =
      c.status === 'REJECTED'
        ? 'reject'
        : c.status === 'SHORTLISTED' || c.status === 'INVITED'
        ? 'invite'
        : (c.total_score_S || 0) >= 50
        ? 'invite'
        : 'reject';
    setEmailType(initialType);
    updateEmailTemplate(c, initialType);
  };

  const updateEmailTemplate = (c: CandidateResult, type: 'invite' | 'reject') => {
    const job = jobs.find((j) => j.id === selectedJobId);
    const jobTitleName = job ? job.title : 'Backend Engineer';
    const recipientName = c.candidate_name && c.candidate_name.trim()
      ? `${c.candidate_name.trim()} (${c.candidate_code})`
      : `Ứng viên (${c.candidate_code})`;
    if (type === 'invite') {
      setCustomEmailText(`Kính gửi ${recipientName},

Phòng Nhân sự Smart ATS xin chúc mừng bạn!

Hồ sơ ứng tuyển của bạn (Tệp: ${c.original_filename || 'CV'}) đã xuất sắc vượt qua vòng sàng lọc và được Hội đồng Tuyển dụng lựa chọn vào vòng phỏng vấn cho vị trí "${jobTitleName}".

Chúng tôi trân trọng kính mời bạn tham dự buổi Phỏng vấn Chuyên môn (Vòng 1):
• Vị trí ứng tuyển: ${jobTitleName}
• Thời gian: ${interviewTime}
• Địa điểm: ${interviewLocation}
• Nội dung: Trao đổi kỹ thuật chuyên sâu về các dự án bạn đã triển khai trong CV

Vui lòng phản hồi xác nhận tham dự trước 17:00 ngày làm việc tiếp theo để chúng tôi sắp xếp lịch đón tiếp chu đáo.

Trân trọng,
Hội Đồng Tuyển Dụng Smart ATS`);
    } else {
      const s1Map = (c as any).xai_explanation?.s1_details || c.full_result_json?.xai_explanation?.s1_details || {};
      const missingSkills = Object.values(s1Map)
        .filter((d: any) => d.m_k === 0)
        .map((d: any) => d.name)
        .slice(0, 3);
      const gapSentence = missingSkills.length > 0
        ? `Trong đợt tuyển dụng lần này, Hội đồng đang ưu tiên các hồ sơ có kinh nghiệm triển khai dự án thực tế sâu hơn với một số công nghệ trọng tâm như ${missingSkills.join(', ')}.`
        : `Trong đợt tuyển dụng lần này, Hội đồng cần ưu tiên những hồ sơ có mức độ tương thích và kinh nghiệm thực chiến sát hơn với yêu cầu dự án hiện tại của đội ngũ.`;

      setCustomEmailText(`Kính gửi ${recipientName},

Phòng Nhân sự & Hội Đồng Tuyển Dụng Smart ATS chân thành cảm ơn bạn đã dành thời gian quan tâm và gửi hồ sơ ứng tuyển cho vị trí "${jobTitleName}".

Chúng tôi đánh giá cao tinh thần cầu tiến cùng nền tảng kiến thức mà bạn đã thể hiện qua hồ sơ. Tuy nhiên, sau khi xem xét kỹ lưỡng giữa yêu cầu công việc và định hướng nhân sự của vị trí này, chúng tôi rất tiếc phải thông báo rằng hồ sơ của bạn chưa phù hợp để tiếp tục đồng hành ở vòng phỏng vấn lần này. ${gapSentence}

Chúng tôi xin phép lưu giữ thông tin hồ sơ của bạn trong danh sách ứng viên tiềm năng và sẽ chủ động liên hệ lại ngay khi có cơ hội nghề nghiệp mới phù hợp hơn với năng lực của bạn.

Chúc bạn nhiều sức khỏe và gặt hái thật nhiều thành công trên con đường sự nghiệp sắp tới!

Trân trọng,
Phòng Nhân Sự Smart ATS`);
    }
  };

  const handleSendEmail = async () => {
    if (!emailCandidate || !emailCandidate.eval_id) return;
    const newStatus = emailType === 'invite' ? 'INVITED' : 'REJECTED';
    try {
      await fetch(`${API_BASE}/api/hr/send-letter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eval_id: emailCandidate.eval_id,
          candidate_user_id: emailCandidate.user_id,
          candidate_code: emailCandidate.candidate_code,
          job_id: selectedJobId || 1,
          letter_type: emailType,
          title: emailType === 'invite' ? 'Thư Mời Phỏng Vấn (Vòng Chuyên Môn)' : 'Thư Thông Báo Kết Quả Tuyển Dụng',
          content: customEmailText,
          interview_time: interviewTime,
          interview_location: interviewLocation,
          sender_name: 'Hội Đồng Tuyển Dụng Smart ATS'
        })
      });
      await handleStatusChange(emailCandidate.eval_id, newStatus);
      alert(`Đã lưu và gửi ${emailType === 'invite' ? 'Thư mời phỏng vấn' : 'Thư thông báo từ chối'} thành công tới ứng viên [${emailCandidate.candidate_code}]!\nTrạng thái hồ sơ đã tự động cập nhật sang: [${newStatus === 'INVITED' ? 'ĐÃ MỜI PHỎNG VẤN' : 'CHƯA PHÙ HỢP'}].`);
      setEmailCandidate(null);
    } catch {
      alert('Lỗi kết nối khi gửi thư tuyển dụng!');
    }
  };

  const renderCandidateWarnings = (c: CandidateResult) => {
    const warns = c.warnings || c.full_result_json?.warnings || [];
    const isStuffed = warns.some((w: string) => w.includes('KEYWORD_STUFFING'));
    const isMissingProj = warns.some((w: string) => w.includes('EXTRACTION_WARNING'));
    const isMismatch = warns.some((w: string) => w.includes('MISMATCH'));

    if (warns.length === 0) {
      return (
        <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px' }}>
          ✓ Hợp Lệ
        </span>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
        {isStuffed && (
          <span
            className="badge badge-red"
            style={{ fontSize: '10px', padding: '2px 6px', fontWeight: 700 }}
            title="Nghi vấn nhồi từ khóa: Kỹ năng chỉ liệt kê rời rạc ở danh mục, không có ngữ cảnh dự án"
          >
            🚨 Nhồi Từ Khóa
          </span>
        )}
        {isMissingProj && (
          <span
            className="badge badge-yellow"
            style={{ fontSize: '10px', padding: '2px 6px' }}
            title="Không tìm thấy phân vùng Dự án hoặc Kinh nghiệm làm việc"
          >
            ⚠️ Thiếu Dự Án
          </span>
        )}
        {isMismatch && (
          <span
            className="badge badge-yellow"
            style={{ fontSize: '10px', padding: '2px 6px' }}
            title="Điểm từ khóa cao nhưng độ tương đồng ngữ nghĩa dự án quá thấp"
          >
            ⚠️ Lệch Ngữ Nghĩa
          </span>
        )}
      </div>
    );
  };

  // ============================================================================
  // API CALLS
  // ============================================================================
  const loginWithCredentials = async (ident: string, pass: string) => {
    if (!ident.trim() || !pass.trim()) {
      setLoginError('Vui lòng nhập đầy đủ tài khoản và mật khẩu');
      return;
    }
    setLoginError('');
    setIsSubmittingLogin(true);

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: ident.trim(), password: pass.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.detail || 'Tên đăng nhập hoặc mật khẩu không chính xác');
        return;
      }
      setCurrentUser(data.user);
      localStorage.setItem('smart_ats_user', JSON.stringify(data.user));
    } catch {
      setLoginError('Không thể kết nối đến máy chủ Backend (Port 8000). Vui lòng kiểm tra lại dịch vụ!');
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    loginWithCredentials(loginIdentifier, loginPassword);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('smart_ats_user');
  };

  const handleRegisterCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regData)
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.detail || 'Đăng ký thất bại');
        return;
      }
      alert('Đăng ký tài khoản ứng viên thành công! Bạn có thể đăng nhập ngay.');
      setLoginTab('login');
      setLoginIdentifier(regData.username);
      setLoginPassword(regData.password);
    } catch {
      alert('Lỗi đăng ký tài khoản!');
    }
  };

  const fetchJobs = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/jobs`);
      const data = await res.json();
      setJobs(data || []);
      if (data && data.length > 0 && selectedJobId === null) {
        setSelectedJobId(data[0].id);
        setCandidateTargetJobId(data[0].id);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách JD:', err);
    }
  };

  const fetchTaxonomy = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/skills`);
      const data = await res.json();
      setTaxonomy(data);
    } catch (err) {
      console.error('Lỗi tải từ điển kỹ năng:', err);
    }
  };

  const fetchRankings = async (jobId: number) => {
    try {
      const res = await fetch(`${API_BASE}/api/jobs/${jobId}/rankings`);
      const data = await res.json();
      const formatted = (data || []).map((d: any) => ({
        ...(d.full_result_json || {}),
        eval_id: d.eval_id,
        user_id: d.user_id || d.full_result_json?.user_id || undefined,
        candidate_code: d.candidate_code || 'N/A',
        candidate_name: d.candidate_name || d.full_result_json?.candidate_name || '',
        original_filename: d.original_filename || 'unknown.pdf',
        raw_text: d.raw_text || d.full_result_json?.raw_text || '',
        total_score_S: parseFloat(d.total_score_s || '0'),
        scores: d.full_result_json?.scores || {
          s1_required_skills: parseFloat(d.score_s1 || '0'),
          s2_preferred_skills: parseFloat(d.score_s2 || '0'),
          s3_semantic_match: parseFloat(d.score_s3 || '0')
        },
        status: d.status || 'SCORED',
        submitted_at: d.submitted_at || d.evaluated_at || null,
        evaluated_at: d.evaluated_at || null,
        decision_at: d.decision_at || null
      }));
      setRankings(formatted);
    } catch (err) {
      console.error('Lỗi tải bảng xếp hạng:', err);
    }
  };

  const fetchStats = async (jobId: number) => {
    try {
      const res = await fetch(`${API_BASE}/api/dashboard/stats/${jobId}`);
      const data = await res.json();
      setStats(data);
    } catch (err) {
      console.error('Lỗi tải thống kê điều hành:', err);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/users`);
      const data = await res.json();
      setUsersList(data || []);
    } catch (err) {
      console.error('Lỗi tải danh sách tài khoản:', err);
    }
  };

  const fetchMyApplications = async (userId: number) => {
    try {
      const res = await fetch(`${API_BASE}/api/candidates/my-applications/${userId}`);
      const data = await res.json();
      setMyApplications(data || []);
    } catch (err) {
      console.error('Lỗi tải hồ sơ cá nhân:', err);
    }
  };

  // Helper để lấy danh sách phẳng các kỹ năng an toàn 100%
  const getAvailableSkillsList = () => {
    if (!taxonomy) return [];
    if (taxonomy.skills && typeof taxonomy.skills === 'object') {
      return Object.entries(taxonomy.skills).map(([key, val]: any) => ({
        id: key,
        name: val?.name || val?.standard_name || key,
        category: val?.category || 'Kỹ năng'
      }));
    }
    if (taxonomy.categories && typeof taxonomy.categories === 'object') {
      const list: any[] = [];
      Object.entries(taxonomy.categories).forEach(([catKey, skills]: any) => {
        if (Array.isArray(skills)) {
          skills.forEach((s) => {
            list.push({ id: s.id, name: s.name, category: catKey });
          });
        }
      });
      return list;
    }
    return [];
  };

  // Quản lý JD: Tạo mới / Cập nhật
  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobTitle.trim()) return alert('Vui lòng nhập tiêu đề tuyển dụng');

    const payload = {
      title: jobTitle,
      required_skills: jobRequiredSkills,
      preferred_skills: jobPreferredSkills,
      requirements_text: jobReqText,
      status: 'ACTIVE'
    };

    try {
      let res;
      if (editingJobId) {
        res = await fetch(`${API_BASE}/api/jobs/${editingJobId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        res = await fetch(`${API_BASE}/api/jobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }

      if (res.ok) {
        alert(editingJobId ? 'Cập nhật JD thành công!' : 'Tạo mới JD thành công!');
        setEditingJobId(null);
        setJobTitle('');
        fetchJobs();
      } else {
        alert('Lỗi lưu tin tuyển dụng!');
      }
    } catch {
      alert('Không thể kết nối đến máy chủ!');
    }
  };

  const handleCloneJob = (job: Job) => {
    setEditingJobId(null);
    setJobTitle(`${job.title} (Bản sao đợt mới)`);
    setJobRequiredSkills(job.required_skills || []);
    setJobPreferredSkills(job.preferred_skills || []);
    setJobReqText(job.requirements_text || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditJob = (job: Job) => {
    setEditingJobId(job.id);
    setJobTitle(job.title);
    setJobRequiredSkills(job.required_skills || []);
    setJobPreferredSkills(job.preferred_skills || []);
    setJobReqText(job.requirements_text || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Nạp CV hàng loạt (HR)
  const handleBatchUpload = async () => {
    if (!selectedJobId) return alert('Vui lòng chọn vị trí tuyển dụng trước khi nạp CV');
    if (selectedFiles.length === 0) return alert('Vui lòng chọn ít nhất 1 file CV (PDF hoặc DOCX)');

    setIsProcessing(true);
    const formData = new FormData();
    selectedFiles.forEach((f) => formData.append('files', f));

    try {
      const res = await fetch(`${API_BASE}/api/jobs/${selectedJobId}/upload-batch`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.detail || 'Lỗi xử lý file CV');
        return;
      }
      alert(`Đã hoàn tất sàng lọc tự động ${data.total_cvs_processed} hồ sơ!`);
      setSelectedFiles([]);
      fetchRankings(selectedJobId);
      fetchStats(selectedJobId);
      setCurrentStep(3); // Tự động chuyển qua Bước 3 để xem bảng xếp hạng
    } catch {
      alert('Lỗi khi nạp CV lên máy chủ!');
    } finally {
      setIsProcessing(false);
    }
  };

  // Ứng viên tự nộp hồ sơ
  const handleCandidateApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateTargetJobId) return alert('Vui lòng chọn vị trí tuyển dụng muốn ứng tuyển');
    if (!candidateFile) return alert('Vui lòng chọn file CV (PDF hoặc DOCX) của bạn');

    setIsApplying(true);
    const formData = new FormData();
    formData.append('file', candidateFile);
    if (currentUser?.id) {
      formData.append('user_id', currentUser.id.toString());
    }

    try {
      const res = await fetch(`${API_BASE}/api/jobs/${candidateTargetJobId}/apply`, {
        method: 'POST',
        body: formData
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok) {
        alert((data && data.detail) || `Máy chủ phản hồi mã lỗi ${res.status}. Vui lòng thử lại!`);
        return;
      }
      alert('🎉 Nộp hồ sơ thành công! AI đã phân tích hồ sơ và gửi thông báo trực tiếp đến Hội đồng Tuyển dụng HR.');
      setCandidateFile(null);
      if (currentUser?.id) {
        fetchMyApplications(currentUser.id);
      }
      setActiveTab('candidate_results');
    } catch (err: any) {
      console.error('Lỗi nộp hồ sơ:', err);
      alert('Không thể kết nối đến máy chủ tuyển dụng (Port 8000)! Vui lòng kiểm tra kết nối máy chủ.');
    } finally {
      setIsApplying(false);
    }
  };

  // Chuyển trạng thái tuyển dụng
  const handleStatusChange = async (evalId: number, newStatus: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/evaluations/${evalId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        const data = await res.json();
        setRankings((prev) =>
          prev.map((r) =>
            r.eval_id === evalId
              ? { ...r, status: newStatus, decision_at: data.decision_at || r.decision_at }
              : r
          )
        );
        if (data.ml_status) {
          setMlStatus((prev: any) => ({ ...(prev || {}), status: data.ml_status }));
        }
        if (selectedJobId) fetchStats(selectedJobId);
      }
    } catch {
      alert('Lỗi cập nhật trạng thái ứng viên!');
    }
  };

  // Xuất file CSV
  const handleExportCSV = () => {
    if (!rankings || rankings.length === 0) return alert('Chưa có dữ liệu bảng xếp hạng để xuất file');
    let csvContent = 'data:text/csv;charset=utf-8,\uFEFF';
    csvContent += 'Thứ hạng,Mã ứng viên,Tên file gốc,Điểm phù hợp,Kỹ năng cốt lõi (50%),Kỹ năng ưu tiên (20%),Độ khớp dự án (30%),Trạng thái tuyển dụng,Cảnh báo hệ thống\n';

    rankings.forEach((r, idx) => {
      const warns = r.warnings && r.warnings.length > 0 ? `"${r.warnings.join('; ')}"` : 'Không';
      csvContent += `${idx + 1},${r.candidate_code},"${r.original_filename || ''}",${r.total_score_S},${r.scores?.s1_required_skills ?? 0},${r.scores?.s2_preferred_skills ?? 0},${r.scores?.s3_semantic_match ?? 0},${r.status || 'SCORED'},${warns}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Bang_Xep_Hang_Job_${selectedJobId}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Chạy so sánh khoa học đối đầu
  const handleRunComparison = async () => {
    if (!selectedJobId) return alert('Vui lòng chọn JD để so sánh');
    setIsComparing(true);
    try {
      const res = await fetch(`${API_BASE}/api/experiments/compare/${selectedJobId}`);
      const data = await res.json();
      if (!res.ok) return alert(data.detail || 'Lỗi so sánh thực nghiệm');
      setCompData(data);
    } catch {
      alert('Lỗi kết nối khi chạy so sánh đối đầu!');
    } finally {
      setIsComparing(false);
    }
  };

  // Xóa tài khoản (Admin/BQT)
  const handleDeleteUser = async (userId: number) => {
    if (!confirm('Bạn có chắc chắn muốn xóa tài khoản này?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/auth/users/${userId}`, {
        method: 'DELETE',
        headers: { operator_role: currentUser?.role || 'admin' }
      });
      const data = await res.json();
      if (!res.ok) return alert(data.detail || 'Lỗi xóa tài khoản');
      alert('Đã xóa tài khoản thành công!');
      fetchUsers();
    } catch {
      alert('Lỗi khi xóa tài khoản!');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/api/auth/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newUserData, role: newUserRole })
      });
      const data = await res.json();
      if (!res.ok) return alert(data.detail || 'Lỗi tạo tài khoản');
      alert('Tạo tài khoản người dùng thành công!');
      setNewUserData({ username: '', email: '', phone: '', password: '', full_name: '' });
      fetchUsers();
    } catch {
      alert('Lỗi kết nối máy chủ khi tạo tài khoản!');
    }
  };

  // ============================================================================
  // GIAO DIỆN ĐĂNG NHẬP (CHUẨN DOANH NGHIỆP — AUTHENTIC ENTERPRISE LOGIN)
  // ============================================================================
  if (!currentUser) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: isDark
          ? 'radial-gradient(circle at 18% 20%, rgba(6, 182, 212, 0.22) 0%, transparent 42%), radial-gradient(circle at 82% 80%, rgba(37, 99, 235, 0.28) 0%, transparent 45%), linear-gradient(135deg, #050b18 0%, #0b1630 50%, #071b2e 100%)'
          : 'radial-gradient(circle at 18% 20%, rgba(56, 189, 248, 0.24) 0%, transparent 45%), radial-gradient(circle at 82% 80%, rgba(37, 99, 235, 0.18) 0%, transparent 45%), linear-gradient(135deg, #eff6ff 0%, #e0f2fe 50%, #f8fafc 100%)',
        padding: '20px',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <button
          type="button"
          onClick={toggleTheme}
          style={{
            position: 'absolute', top: '20px', right: '24px', zIndex: 10,
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '8px 14px', borderRadius: '999px',
            border: isDark ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid #cbd5e1',
            background: isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(255, 255, 255, 0.88)',
            color: isDark ? '#e2e8f0' : '#0f172a',
            backdropFilter: 'blur(10px)', cursor: 'pointer', fontSize: '12px', fontWeight: 700,
            boxShadow: '0 4px 14px rgba(15, 23, 42, 0.12)'
          }}
        >
          {isDark ? <Sun size={14} color="#fbbf24" /> : <Moon size={14} color="#2563eb" />}
          {isDark ? 'Chế độ Sáng' : 'Chế độ Tối'}
        </button>
        <div style={{
          position: 'absolute', top: '-90px', left: '-90px', width: '320px', height: '320px',
          borderRadius: '50%', background: 'radial-gradient(circle, rgba(34,211,238,0.18), transparent 70%)',
          filter: 'blur(24px)', pointerEvents: 'none', animation: 'atsFloatGlow 7s ease-in-out infinite'
        }} />
        <div style={{
          position: 'absolute', bottom: '-110px', right: '-80px', width: '360px', height: '360px',
          borderRadius: '50%', background: 'radial-gradient(circle, rgba(37,99,235,0.22), transparent 70%)',
          filter: 'blur(28px)', pointerEvents: 'none', animation: 'atsFloatGlow 9s ease-in-out infinite reverse'
        }} />
        <div style={{
          width: '100%',
          maxWidth: '460px',
          background: 'rgba(255, 255, 255, 0.98)',
          backdropFilter: 'blur(16px)',
          borderRadius: '18px',
          boxShadow: '0 28px 70px rgba(2, 6, 23, 0.55), 0 0 0 1px rgba(148, 163, 184, 0.2)',
          overflow: 'hidden',
          position: 'relative',
          zIndex: 1,
          animation: 'atsModalPop 0.35s ease-out'
        }}>
          {/* Header Card */}
          <div style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 58%, #0284c7 100%)',
            padding: '28px 24px 24px',
            textAlign: 'center',
            color: '#ffffff',
            position: 'relative',
            borderBottom: '1px solid rgba(56, 189, 248, 0.25)'
          }}>
            <div style={{
              width: '76px', height: '76px',
              background: 'rgba(255,255,255,0.14)',
              borderRadius: '20px',
              padding: '5px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 14px',
              boxShadow: '0 12px 32px rgba(6, 182, 212, 0.45), inset 0 0 0 1px rgba(255,255,255,0.28)'
            }}>
              <img
                src="/logo-icon.png"
                alt="Smart ATS Logo"
                style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '15px' }}
              />
            </div>
            <h1 style={{ fontSize: '27px', fontWeight: 900, margin: 0, letterSpacing: '-0.6px', textShadow: '0 2px 12px rgba(0,0,0,0.28)' }}>
              Smart{' '}
              <span style={{
                background: 'linear-gradient(135deg, #67e8f9 0%, #22d3ee 50%, #38bdf8 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent'
              }}>
                ATS
              </span>
            </h1>
            <p style={{ fontSize: '12.5px', color: '#bae6fd', marginTop: '6px', margin: 0, fontWeight: 500 }}>
              Hệ Thống Tuyển Dụng &amp; Sàng Lọc Hồ Sơ Thông Minh
            </p>
          </div>

          {/* Navigation Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <button
              type="button"
              onClick={() => { setLoginTab('login'); setLoginError(''); }}
              style={{
                flex: 1,
                padding: '14px',
                fontSize: '14px',
                fontWeight: 700,
                border: 'none',
                background: loginTab === 'login' ? '#ffffff' : 'transparent',
                color: loginTab === 'login' ? '#1e40af' : '#64748b',
                borderBottom: loginTab === 'login' ? '3px solid #2563eb' : 'none',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              🔐 Đăng Nhập
            </button>
            <button
              type="button"
              onClick={() => { setLoginTab('register'); setLoginError(''); }}
              style={{
                flex: 1,
                padding: '14px',
                fontSize: '14px',
                fontWeight: 700,
                border: 'none',
                background: loginTab === 'register' ? '#ffffff' : 'transparent',
                color: loginTab === 'register' ? '#1e40af' : '#64748b',
                borderBottom: loginTab === 'register' ? '3px solid #2563eb' : 'none',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              📝 Đăng Ký Ứng Viên
            </button>
          </div>

          <div style={{ padding: '24px' }}>
            {loginError && (
              <div style={{ padding: '12px 14px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: '8px', marginBottom: '16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <span>{loginError}</span>
              </div>
            )}

            {loginTab === 'login' ? (
              /* TAB ĐĂNG NHẬP THỰC TẾ */
              <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                    Tài khoản đăng nhập
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    style={{ width: '100%', padding: '11px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                    placeholder="Username, Email hoặc Số điện thoại..."
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                    Mật khẩu
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="form-control"
                      style={{ width: '100%', padding: '11px 40px 11px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                      title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmittingLogin}
                  style={{ width: '100%', padding: '12px', fontSize: '14px', fontWeight: 700, borderRadius: '8px', marginTop: '6px', background: '#2563eb' }}
                >
                  {isSubmittingLogin ? 'Đang xác thực hệ thống...' : 'Đăng Nhập'}
                </button>
              </form>
            ) : (
              /* TAB ĐĂNG KÝ ỨNG VIÊN THỰC TẾ */
              <form onSubmit={handleRegisterCandidate} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    Họ và tên
                  </label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                    placeholder="Nguyễn Văn A"
                    required
                    value={regData.full_name}
                    onChange={(e) => setRegData({ ...regData, full_name: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    Tên đăng nhập (Username)
                  </label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                    placeholder="nguyenvana"
                    required
                    value={regData.username}
                    onChange={(e) => setRegData({ ...regData, username: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    Email liên hệ
                  </label>
                  <input
                    type="email"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                    placeholder="nguyenvana@gmail.com"
                    required
                    value={regData.email}
                    onChange={(e) => setRegData({ ...regData, email: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                    placeholder="0912345678"
                    required
                    value={regData.phone}
                    onChange={(e) => setRegData({ ...regData, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    Mật khẩu
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                      placeholder="••••••••"
                      required
                      value={regData.password}
                      onChange={(e) => setRegData({ ...regData, password: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                      title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%', padding: '12px', fontWeight: 700, borderRadius: '8px', marginTop: '6px', background: '#16a34a', border: 'none', color: '#ffffff', cursor: 'pointer' }}
                >
                  Hoàn Tất Đăng Ký Tài Khoản
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // GIAO DIỆN CHÍNH (AUTHENTICATED APPLICATION PORTAL)
  // ============================================================================
  const isCandidate = currentUser.role === 'candidate';
  const isAdmin = currentUser.role === 'admin';
  const isHR = currentUser.role === 'hr' || currentUser.role === 'admin';
  
  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      background: isDark
        ? 'radial-gradient(circle at 16% 12%, rgba(6, 182, 212, 0.12) 0%, transparent 40%), radial-gradient(circle at 88% 85%, rgba(37, 99, 235, 0.14) 0%, transparent 44%), linear-gradient(180deg, #060d1b 0%, #091224 100%)'
        : 'radial-gradient(circle at 14% 10%, rgba(14, 165, 233, 0.08) 0%, transparent 38%), radial-gradient(circle at 90% 88%, rgba(37, 99, 235, 0.08) 0%, transparent 42%), linear-gradient(180deg, #f8fafc 0%, #eff4fa 100%)',
      color: isDark ? '#f1f5f9' : '#0f172a',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      transition: 'background 0.25s ease, color 0.2s ease'
    }}>
      {/* =====================================================================
          1. SIDEBAR TRÁI CỐ ĐỊNH (ENTERPRISE NAVIGATION)
         ===================================================================== */}
      <aside style={{
        width: '248px', flexShrink: 0,
        background: 'linear-gradient(180deg, #091124 0%, #0f172a 55%, #0c1f3d 100%)',
        color: '#f8fafc',
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        position: 'sticky', top: 0, height: '100vh', overflowY: 'auto',
        borderRight: '1px solid rgba(56, 189, 248, 0.16)',
        boxShadow: '4px 0 24px rgba(2, 6, 23, 0.22)'
      }}>
        <div>
          {/* Brand Logo */}
          <div style={{
            padding: '18px 16px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'flex', alignItems: 'center', gap: '12px',
            background: 'linear-gradient(90deg, rgba(6, 182, 212, 0.12) 0%, rgba(37, 99, 235, 0.04) 100%)'
          }}>
            <div style={{
              width: '46px', height: '46px', flexShrink: 0,
              borderRadius: '13px', overflow: 'hidden',
              boxShadow: '0 0 20px rgba(34, 211, 238, 0.45), 0 4px 12px rgba(0,0,0,0.35)',
              border: '1.5px solid rgba(56, 189, 248, 0.55)'
            }}>
              <img
                src="/logo-icon.png"
                alt="Smart ATS"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div>
              <div style={{ fontSize: '21px', fontWeight: 900, letterSpacing: '-0.03em', color: '#ffffff', lineHeight: 1.1 }}>
                Smart{' '}
                <span style={{
                  background: 'linear-gradient(135deg, #22d3ee 0%, #38bdf8 55%, #60a5fa 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  filter: 'drop-shadow(0 0 8px rgba(34, 211, 238, 0.35))'
                }}>
                  ATS
                </span>
              </div>
            </div>
          </div>

          {/* Menu Điều Hướng */}
          <nav style={{ padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {isHR && (
              <>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '6px 10px 4px' }}>
                  Tổng Quan &amp; Tuyển Dụng
                </div>
                <button
                  type="button"
                  onClick={() => { setActiveTab('home'); if (selectedJobId) { fetchStats(selectedJobId); fetchRankings(selectedJobId); } }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'home' ? '#2563eb' : 'transparent',
                    color: activeTab === 'home' ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <Award size={16} /> Trang Chủ
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('stepper'); setCurrentStep(1); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'stepper' && currentStep === 1 ? '#2563eb' : 'transparent',
                    color: activeTab === 'stepper' && currentStep === 1 ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <Briefcase size={16} /> Quản Lý Tin Tuyển
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('stepper'); setCurrentStep(2); fetchPendingApplications(); }}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'stepper' && currentStep === 2 ? '#2563eb' : 'transparent',
                    color: activeTab === 'stepper' && currentStep === 2 ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}><UploadCloud size={16} /> Tiếp Nhận &amp; Nộp CV</span>
                  {pendingApps.length > 0 && (
                    <span style={{ background: '#ef4444', color: '#fff', fontSize: '10px', padding: '1px 6px', borderRadius: '999px', fontWeight: 800 }}>
                      {pendingApps.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('stepper'); setCurrentStep(3); if (selectedJobId) fetchRankings(selectedJobId); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'stepper' && currentStep === 3 ? '#2563eb' : 'transparent',
                    color: activeTab === 'stepper' && currentStep === 3 ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <Award size={16} /> Bảng Xếp Hạng
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('stepper'); setCurrentStep(4); if (selectedJobId) fetchStats(selectedJobId); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'stepper' && currentStep === 4 ? '#2563eb' : 'transparent',
                    color: activeTab === 'stepper' && currentStep === 4 ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <Mail size={16} /> Gửi Quyết Định
                </button>
              </>
            )}

            {isAdmin && (
              <>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '12px 10px 4px' }}>
                  Hệ Thống
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'users' ? '#2563eb' : 'transparent',
                    color: activeTab === 'users' ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <Users size={16} /> Quản Trị Tài Khoản
                </button>
              </>
            )}

            {isCandidate && (
              <>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '6px 10px 4px' }}>
                  Cổng Ứng Viên
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('candidate_apply')}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'candidate_apply' ? '#2563eb' : 'transparent',
                    color: activeTab === 'candidate_apply' ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <UploadCloud size={16} /> Vị Trí &amp; Nộp CV
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('candidate_results'); if (currentUser.id) fetchMyApplications(currentUser.id); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'candidate_results' ? '#2563eb' : 'transparent',
                    color: activeTab === 'candidate_results' ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <FileText size={16} /> Lịch Sử Ứng Tuyển
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('candidate_mailbox'); if (currentUser.id) fetchCandidateLetters(currentUser.id); }}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', textAlign: 'left',
                    padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                    background: activeTab === 'candidate_mailbox' ? '#2563eb' : 'transparent',
                    color: activeTab === 'candidate_mailbox' ? '#ffffff' : '#cbd5e1'
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}><Mail size={16} /> Hộp Thư Tuyển Dụng</span>
                  {candidateLetters.length > 0 && (
                    <span style={{ background: '#16a34a', color: '#fff', fontSize: '10px', padding: '1px 6px', borderRadius: '999px', fontWeight: 800 }}>
                      {candidateLetters.length}
                    </span>
                  )}
                </button>
              </>
            )}
          </nav>
        </div>

        {/* User Profile & Actions Footer */}
        <div style={{ padding: '14px', borderTop: '1px solid #1e293b', background: '#0b1120' }}>
          <div style={{ marginBottom: '10px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentUser.full_name}
            </div>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>
              {currentUser.role === 'admin' ? '👑 Quản Trị Viên' : currentUser.role === 'hr' ? '👥 Chuyên Viên HR' : '🎓 Ứng Viên'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              onClick={handleOpenProfileModal}
              style={{ flex: 1, padding: '7px 8px', fontSize: '11px', fontWeight: 600, background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '6px', cursor: 'pointer' }}
            >
              ⚙️ Hồ Sơ
            </button>
            <button
              type="button"
              onClick={handleLogout}
              style={{ padding: '7px 10px', fontSize: '11px', fontWeight: 600, background: '#7f1d1d', color: '#fecaca', border: 'none', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
              title="Đăng xuất"
            >
              <LogOut size={13} /> Thoát
            </button>
          </div>
        </div>
      </aside>

      {/* =====================================================================
          2. KHU VỰC GIỮA (TOPBAR + MAIN WORKSPACE)
         ===================================================================== */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header style={{
          background: isDark ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 255, 255, 0.86)',
          backdropFilter: 'blur(12px)',
          padding: '12px 24px',
          borderBottom: isDark ? '1px solid rgba(51, 65, 85, 0.75)' : '1px solid rgba(226, 232, 240, 0.9)',
          boxShadow: isDark ? '0 2px 16px rgba(0, 0, 0, 0.28)' : '0 2px 12px rgba(15, 23, 42, 0.03)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px',
          position: 'sticky', top: 0, zIndex: 90
        }}>
          <div>
            <h1 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: isDark ? '#f8fafc' : '#0f172a' }}>
              {activeTab === 'home'
                ? 'Trang Chủ — Tổng Quan Hệ Thống Tuyển Dụng'
                : activeTab === 'stepper'
                ? 'Quy Trình Tuyển Dụng & Sàng Lọc Hồ Sơ'
                : activeTab === 'experiments'
                ? 'Đối Chiếu Thuật Toán (Smart ATS vs BM25Plus)'
                : activeTab === 'users'
                ? 'Quản Trị Người Dùng & Phân Quyền'
                : activeTab === 'candidate_apply'
                ? 'Vị Trí Tuyển Dụng & Nộp Hồ Sơ'
                : activeTab === 'candidate_results'
                ? 'Lịch Sử Ứng Tuyển Của Tôi'
                : 'Hộp Thư Tuyển Dụng'}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                padding: '7px 12px', borderRadius: '999px',
                border: isDark ? '1px solid #334155' : '1px solid #cbd5e1',
                background: isDark ? '#1e293b' : '#f8fafc',
                color: isDark ? '#f1f5f9' : '#0f172a',
                cursor: 'pointer', fontSize: '12px', fontWeight: 700,
                transition: 'all 0.2s'
              }}
            >
              {isDark ? <Sun size={14} color="#fbbf24" /> : <Moon size={14} color="#2563eb" />}
              {isDark ? 'Sáng' : 'Tối'}
            </button>
            {!isCandidate && jobs.length > 0 && (
              <select
                style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600, background: '#f8fafc', maxWidth: '280px' }}
                value={selectedJobId || ''}
                onChange={(e) => setSelectedJobId(Number(e.target.value))}
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>JD #{j.id}: {j.title}</option>
                ))}
              </select>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '6px 10px', fontSize: '12px' }}
              onClick={() => setShowRightPanel(!showRightPanel)}
              title="Ẩn/Hiện bảng Tổng quan bên phải"
            >
              {showRightPanel ? 'Ẩn Tổng Quan ▸' : '◂ Hiện Tổng Quan'}
            </button>

            {/* Chuông Thông Báo */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 10px', position: 'relative', display: 'flex', alignItems: 'center', gap: '4px' }}
                onClick={() => {
                  setShowNotifications(!showNotifications);
                  fetchNotifications();
                }}
                title="Xem thông báo hệ thống"
              >
                <Bell size={16} color="#334155" />
                {notifications.filter((n) => !n.is_read).length > 0 && (
                  <span style={{
                    position: 'absolute', top: '-4px', right: '-4px',
                    background: '#ef4444', color: '#fff', fontSize: '10px', fontWeight: 800,
                    width: '18px', height: '18px', borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 2px 4px rgba(239,68,68,0.4)'
                  }}>
                    {notifications.filter((n) => !n.is_read).length}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div style={{
                  position: 'absolute', right: 0, top: '100%', marginTop: '8px', width: '360px',
                  background: isDark ? '#0f172a' : '#ffffff', borderRadius: '10px', boxShadow: '0 14px 36px rgba(0,0,0,0.28)',
                  border: isDark ? '1px solid #334155' : '1px solid #cbd5e1', zIndex: 1100, overflow: 'hidden'
                }}>
                  <div style={{ padding: '12px 16px', background: isDark ? '#111c33' : '#f8fafc', borderBottom: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 800, fontSize: '13px', color: isDark ? '#f8fafc' : '#1e293b' }}>🔔 Thông Báo Mới</span>
                    <span style={{ fontSize: '11px', color: isDark ? '#94a3b8' : '#64748b' }}>{notifications.length} thông báo</span>
                  </div>
                  <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '12px' }}>
                        Chưa có thông báo mới nào.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            markNotificationRead(n.id);
                            setSelectedNotif(n);
                            setShowNotifications(false);
                          }}
                          style={{
                            padding: '12px 16px', borderBottom: isDark ? '1px solid #1e293b' : '1px solid #f1f5f9', cursor: 'pointer',
                            background: n.is_read ? (isDark ? '#0f172a' : '#ffffff') : (isDark ? 'rgba(22, 163, 74, 0.14)' : '#f0fdf4')
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                            <span style={{ fontSize: '12px', fontWeight: n.is_read ? 600 : 800, color: n.is_read ? (isDark ? '#cbd5e1' : '#475569') : (isDark ? '#86efac' : '#166534') }}>
                              {n.title}
                            </span>
                            {!n.is_read && <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />}
                          </div>
                          <div style={{ fontSize: '11px', color: isDark ? '#94a3b8' : '#64748b', lineHeight: 1.4 }}>{n.content}</div>
                          <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '4px' }}>{formatVNDateTime(n.created_at)}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main style={{ padding: '20px 24px', flex: 1 }}>
      {/* =========================================================================
          TRANG CHỦ (TỔNG QUAN BIỂU ĐỒ TRÒN, BIỂU ĐỒ CỘT & KPI — ĐỘC LẬP KIỂM CHỨNG)
         ========================================================================= */}
      {isHR && activeTab === 'home' && (() => {
        const total = rankings.length;
        const excCount = rankings.filter((r) => (r.total_score_S || 0) >= 80).length;
        const potCount = rankings.filter((r) => (r.total_score_S || 0) >= 50 && (r.total_score_S || 0) < 80).length;
        const lowCount = Math.max(0, total - excCount - potCount);
        const excPct = total > 0 ? Math.round((excCount / total) * 100) : 0;
        const potPct = total > 0 ? Math.round((potCount / total) * 100) : 0;
        const lowPct = total > 0 ? Math.max(0, 100 - excPct - potPct) : 0;
        const avgS = total > 0 ? (rankings.reduce((a, b) => a + (b.total_score_S || 0), 0) / total).toFixed(1) : '0.0';
        const invitedCount = rankings.filter((r) => r.status === 'INVITED' || r.status === 'SHORTLISTED').length;

        // SVG Donut Chart Math (r = 54, C = 339.292)
        const C = 339.292;
        const seg1 = (excPct / 100) * C;
        const seg2 = (potPct / 100) * C;
        const seg3 = (lowPct / 100) * C;

        const statusBars = [
          { label: 'Đã Chấm Điểm', count: rankings.filter((r) => !r.status || r.status === 'SCORED').length, color: '#3b82f6' },
          { label: 'Đã Chọn PV', count: rankings.filter((r) => r.status === 'SHORTLISTED').length, color: '#16a34a' },
          { label: 'Đã Mời PV', count: rankings.filter((r) => r.status === 'INVITED').length, color: '#6366f1' },
          { label: 'Từ Chối', count: rankings.filter((r) => r.status === 'REJECTED').length, color: '#ef4444' }
        ];
        const maxStatusCount = Math.max(1, ...statusBars.map((b) => b.count));

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* 4 Thẻ KPI Tổng Quan */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
              <div className="card" style={{ padding: '18px', borderLeft: '4px solid #2563eb' }}>
                <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Tổng Hồ Sơ Đã Sàng Lọc</div>
                <div style={{ fontSize: '28px', fontWeight: 900, color: '#0f172a', margin: '4px 0' }}>{total}</div>
                <div style={{ fontSize: '11px', color: '#2563eb' }}>Tin tuyển dụng #{selectedJobId || 1}</div>
              </div>
              <div className="card" style={{ padding: '18px', borderLeft: '4px solid #16a34a' }}>
                <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Điểm Phù Hợp Trung Bình</div>
                <div style={{ fontSize: '28px', fontWeight: 900, color: '#16a34a', margin: '4px 0' }}>{avgS} <span style={{ fontSize: '14px', color: '#64748b' }}>/ 100</span></div>
                <div style={{ fontSize: '11px', color: '#64748b' }}>Theo trọng số 50/20/30</div>
              </div>
              <div className="card" style={{ padding: '18px', borderLeft: '4px solid #6366f1' }}>
                <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Đã Chọn &amp; Mời Phỏng Vấn</div>
                <div style={{ fontSize: '28px', fontWeight: 900, color: '#4f46e5', margin: '4px 0' }}>{invitedCount}</div>
                <div style={{ fontSize: '11px', color: '#64748b' }}>Đạt chuẩn chuyên môn</div>
              </div>
              <div className="card" style={{ padding: '18px', borderLeft: '4px solid #f59e0b' }}>
                <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Hồ Sơ Đang Chờ Duyệt</div>
                <div style={{ fontSize: '28px', fontWeight: 900, color: '#d97706', margin: '4px 0' }}>{pendingApps.length}</div>
                <div style={{ fontSize: '11px', color: '#d97706', cursor: 'pointer', fontWeight: 600 }} onClick={() => { setActiveTab('stepper'); setCurrentStep(2); }}>
                  Mở hộp chờ duyệt →
                </div>
              </div>
            </div>

            {/* Hàng 2: Biểu đồ Tròn + Biểu đồ Cột Trạng Thái */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              {/* Biểu Đồ Tròn (Donut Chart SVG) */}
              <div className="card" style={{ padding: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', margin: '0 0 16px' }}>
                  🍩 Biểu Đồ Tròn: Phân Bổ Chất Lượng Hồ Sơ
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
                  <svg width="150" height="150" viewBox="0 0 140 140">
                    <circle cx="70" cy="70" r="54" fill="none" stroke="#e2e8f0" strokeWidth="18" />
                    {total > 0 && (
                      <>
                        <circle cx="70" cy="70" r="54" fill="none" stroke="#16a34a" strokeWidth="18"
                          strokeDasharray={`${seg1} ${C}`} strokeDashoffset="0" transform="rotate(-90 70 70)" />
                        <circle cx="70" cy="70" r="54" fill="none" stroke="#f59e0b" strokeWidth="18"
                          strokeDasharray={`${seg2} ${C}`} strokeDashoffset={-seg1} transform="rotate(-90 70 70)" />
                        <circle cx="70" cy="70" r="54" fill="none" stroke="#ef4444" strokeWidth="18"
                          strokeDasharray={`${seg3} ${C}`} strokeDashoffset={-(seg1 + seg2)} transform="rotate(-90 70 70)" />
                      </>
                    )}
                    <text x="70" y="67" textAnchor="middle" fontSize="20" fontWeight="900" fill="#0f172a">{total}</text>
                    <text x="70" y="84" textAnchor="middle" fontSize="10" fontWeight="600" fill="#64748b">Hồ sơ</text>
                  </svg>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#16a34a' }} /> Xuất sắc (≥ 80đ)</span>
                      <b>{excCount} ({excPct}%)</b>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#f59e0b' }} /> Tiềm năng (50–79đ)</span>
                      <b>{potCount} ({potPct}%)</b>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444' }} /> Chưa đạt (&lt; 50đ)</span>
                      <b>{lowCount} ({lowPct}%)</b>
                    </div>
                  </div>
                </div>
              </div>

              {/* Biểu Đồ Cột (Vertical Bar Chart) */}
              <div className="card" style={{ padding: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', margin: '0 0 16px' }}>
                  📊 Biểu Đồ Cột: Tiến Trình Xử Lý Hồ Sơ
                </h3>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around', height: '155px', padding: '12px 8px 0', borderBottom: '2px solid #e2e8f0' }}>
                  {statusBars.map((b) => {
                    const hPct = Math.max(8, Math.round((b.count / maxStatusCount) * 115));
                    return (
                      <div key={b.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', width: '72px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 800, color: b.color }}>{b.count}</span>
                        <div style={{ width: '36px', height: `${hPct}px`, background: b.color, borderRadius: '6px 6px 0 0', transition: 'height 0.3s ease' }} />
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-around', paddingTop: '8px' }}>
                  {statusBars.map((b) => (
                    <span key={b.label} style={{ fontSize: '11px', fontWeight: 600, color: '#475569', width: '72px', textAlign: 'center' }}>{b.label}</span>
                  ))}
                </div>
              </div>
            </div>

            {/* Hàng 3: Biểu Đồ Lỗ Hổng Kỹ Năng (Skill Gap Bar Chart) */}
            {stats?.skill_gaps && stats.skill_gaps.length > 0 && (
              <div className="card" style={{ padding: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', margin: '0 0 14px' }}>
                  🧩 Biểu Đồ Kỹ Năng Thực Chiến Theo Yêu Cầu Tin Tuyển Dụng
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {stats.skill_gaps.map((sg: any) => (
                    <div key={sg.skill} style={{ display: 'grid', gridTemplateColumns: '160px 1fr 120px', alignItems: 'center', gap: '12px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b' }}>{sg.skill}</span>
                      <div style={{ background: '#e2e8f0', height: '14px', borderRadius: '999px', overflow: 'hidden', position: 'relative' }}>
                        <div style={{ width: `${sg.total_percent}%`, background: '#93c5fd', height: '100%', position: 'absolute', left: 0, top: 0 }} />
                        <div style={{ width: `${sg.practical_percent}%`, background: '#2563eb', height: '100%', position: 'absolute', left: 0, top: 0 }} />
                      </div>
                      <span style={{ fontSize: '12px', color: '#475569', textAlign: 'right' }}>
                        <b>{sg.practical_percent}%</b> thực chiến
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Hàng 4: Top 5 Ứng Viên & Vị Trí Tuyển Dụng Đang Mở */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px' }}>
              <div className="card" style={{ padding: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                    🏆 Top 5 Ứng Viên Nổi Bật (JD #{selectedJobId || 1})
                  </h3>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '4px 10px', fontSize: '11px' }}
                    onClick={() => { setActiveTab('stepper'); setCurrentStep(3); }}
                  >
                    Xem Bảng Xếp Hạng →
                  </button>
                </div>
                {rankings.length === 0 ? (
                  <div style={{ fontSize: '12px', color: '#94a3b8' }}>Chưa có hồ sơ nào được chấm điểm cho JD này.</div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Hạng</th>
                        <th>Mã / Tên Tệp</th>
                        <th>Điểm</th>
                        <th>Ngày Nhận</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankings.slice(0, 5).map((r, i) => (
                        <tr key={r.eval_id || i}>
                          <td style={{ fontWeight: 800 }}>#{i + 1}</td>
                          <td style={{ fontSize: '12px' }}>
                            <div><code>{r.candidate_code}</code> {r.candidate_name && <b>• {r.candidate_name}</b>}</div>
                            <div style={{ color: '#64748b', fontSize: '11px' }}>{r.original_filename}</div>
                          </td>
                          <td style={{ fontWeight: 800, color: (r.total_score_S || 0) >= 50 ? '#16a34a' : '#dc2626', whiteSpace: 'nowrap' }}>
                            {r.total_score_S} / 100
                          </td>
                          <td style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap' }}>
                            {formatVNDateTime(r.submitted_at || r.evaluated_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="card" style={{ padding: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a', margin: '0 0 12px' }}>
                  💼 Tin Tuyển Dụng Đang Mở ({jobs.length})
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {jobs.slice(0, 5).map((j) => (
                    <div
                      key={j.id}
                      onClick={() => setSelectedJobId(j.id)}
                      style={{
                        padding: '10px 12px', borderRadius: '8px', cursor: 'pointer',
                        border: j.id === selectedJobId ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                        background: j.id === selectedJobId ? '#eff6ff' : '#f8fafc'
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>#{j.id} — {j.title}</div>
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                        Kỹ năng: {(j.required_skills || []).join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =========================================================================
          CỔNG ỨNG VIÊN (CANDIDATE PORTAL)
         ========================================================================= */}
      {isCandidate && activeTab === 'candidate_apply' && (
        <div className="grid-2">
          {/* Cột trái: Form nộp hồ sơ */}
          <div className="card">
            <h2 className="card-title" style={{ fontSize: '17px', color: '#1e3a8a' }}>
              <UploadCloud size={20} color="#2563eb" />
              Nộp Hồ Sơ Ứng Tuyển (CV)
            </h2>
            <form onSubmit={handleCandidateApply}>
              <div className="form-group">
                <label className="form-label">Chọn vị trí tuyển dụng</label>
                <select
                  className="form-control"
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  value={candidateTargetJobId || ''}
                  onChange={(e) => setCandidateTargetJobId(Number(e.target.value))}
                  required
                >
                  <option value="">-- Chọn vị trí việc làm đang mở --</option>
                  {jobs.filter((j) => j.status === 'ACTIVE').map((j) => (
                    <option key={j.id} value={j.id}>
                      #{j.id} - {j.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Tải lên tệp CV của bạn (PDF / DOCX)</label>
                <div style={{ border: '2px dashed #cbd5e1', borderRadius: '10px', padding: '24px', textAlign: 'center', background: '#f8fafc' }}>
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    id="cand-file"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setCandidateFile(e.target.files[0]);
                      }
                    }}
                  />
                  <label htmlFor="cand-file" style={{ cursor: 'pointer' }}>
                    <UploadCloud size={36} color="#3b82f6" style={{ margin: '0 auto 8px', display: 'block' }} />
                    <span style={{ fontSize: '14px', fontWeight: 600, color: '#2563eb' }}>
                      {candidateFile ? candidateFile.name : 'Bấm vào đây để chọn tệp CV'}
                    </span>
                    <p style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                      Định dạng hỗ trợ: PDF có lớp văn bản hoặc Microsoft Word (DOCX)
                    </p>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={isApplying || !candidateFile}
                style={{ width: '100%', padding: '12px', fontWeight: 700, borderRadius: '8px', marginTop: '12px' }}
              >
                {isApplying ? 'Hệ thống AI đang sàng lọc hồ sơ...' : 'Nộp Hồ Sơ & Kiểm Tra Độ Phù Hợp'}
              </button>
            </form>
          </div>

          {/* Cột phải: Thông tin vị trí đã chọn */}
          <div className="card">
            <h2 className="card-title" style={{ fontSize: '17px', color: '#1e3a8a' }}>
              <Briefcase size={20} color="#2563eb" />
              Chi Tiết Yêu Cầu Vị Trí
            </h2>
            {candidateTargetJobId ? (
              (() => {
                const j = jobs.find((item) => item.id === candidateTargetJobId);
                if (!j) return <p>Không tìm thấy tin tuyển dụng.</p>;
                return (
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '8px' }}>{j.title}</h3>
                    <div style={{ marginBottom: '14px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>Kỹ năng bắt buộc: </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                        {(j.required_skills || []).map((sk) => (
                          <span key={sk} className="badge badge-blue">{sk}</span>
                        ))}
                      </div>
                    </div>
                    {j.preferred_skills && j.preferred_skills.length > 0 && (
                      <div style={{ marginBottom: '14px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>Kỹ năng ưu tiên: </span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                          {j.preferred_skills.map((sk) => (
                            <span key={sk} className="badge badge-yellow">{sk}</span>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>Mô tả công việc & dự án:</span>
                      <pre style={{ whiteSpace: 'pre-wrap', background: '#f8fafc', padding: '12px', borderRadius: '8px', fontSize: '13px', marginTop: '6px', border: '1px solid #e2e8f0', fontFamily: 'inherit' }}>
                        {j.requirements_text}
                      </pre>
                    </div>
                  </div>
                );
              })()
            ) : (
              <p style={{ color: '#64748b', fontSize: '14px' }}>Vui lòng chọn một vị trí tuyển dụng bên trái để xem chi tiết.</p>
            )}
          </div>
        </div>
      )}

      {isCandidate && activeTab === 'candidate_results' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              <FileText size={20} color="#2563eb" />
              Lịch Sử Ứng Tuyển & Phản Hồi AI Của Bạn
            </h2>
            <button
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px' }}
              onClick={() => currentUser.id && fetchMyApplications(currentUser.id)}
            >
              <RefreshCw size={14} /> Làm Mới
            </button>
          </div>

          {myApplications.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
              <Info size={36} style={{ margin: '0 auto 8px', display: 'block', color: '#94a3b8' }} />
              <p>Bạn chưa nộp hồ sơ cho vị trí nào. Hãy qua tab "Vị Trí Tuyển Dụng & Nộp CV" để ứng tuyển!</p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vị Trí Tuyển Dụng</th>
                  <th>Mã Hồ Sơ</th>
                  <th>Tệp CV Gốc</th>
                  <th>Trạng Thái Xét Duyệt</th>
                  <th>Ngày Nộp</th>
                  <th style={{ textAlign: 'center' }}>Hành Động</th>
                </tr>
              </thead>
              <tbody>
                {myApplications.map((app) => (
                  <tr key={app.eval_id}>
                    <td style={{ fontWeight: 700 }}>{app.job_title}</td>
                    <td><code>{app.candidate_code}</code></td>
                    <td style={{ fontSize: '13px', color: '#64748b' }}>{app.original_filename}</td>
                    <td>
                      <span
                        className={`badge ${
                          app.status === 'SHORTLISTED'
                            ? 'badge-green'
                            : app.status === 'INVITED'
                            ? 'badge-blue'
                            : app.status === 'REJECTED'
                            ? 'badge-red'
                            : 'badge-yellow'
                        }`}
                      >
                        {app.status === 'SHORTLISTED'
                          ? 'Đã Chọn Phỏng Vấn'
                          : app.status === 'INVITED'
                          ? '🎉 Đã Nhận Thư Mời'
                          : app.status === 'REJECTED'
                          ? 'Chưa Phù Hợp'
                          : 'Đang Xét Duyệt'}
                      </span>
                    </td>
                    <td style={{ fontSize: '12px', color: '#475569' }}>
                      <div><strong>Nộp:</strong> {formatVNDateTime(app.evaluated_at)}</div>
                      {app.decision_at && <div style={{ color: '#16a34a' }}><strong>KQ:</strong> {formatVNDateTime(app.decision_at)}</div>}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {app.status === 'INVITED' ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '4px 10px', fontSize: '11px', background: '#16a34a', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                          onClick={() => {
                            setActiveTab('candidate_mailbox');
                            if (currentUser?.id) fetchCandidateLetters(currentUser.id);
                          }}
                        >
                          ✉️ Xem Thư Mời
                        </button>
                      ) : (
                        <span style={{ fontSize: '11px', color: '#94a3b8' }}>Đang chờ HR xử lý</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

        </div>
      )}

      {/* =========================================================================
          TAB HỘP THƯ TUYỂN DỤNG RIÊNG BIỆT DÀNH CHO ỨNG VIÊN
         ========================================================================= */}
      {isCandidate && activeTab === 'candidate_mailbox' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                <Mail size={20} color="#2563eb" />
                Hộp Thư Tuyển Dụng & Thư Mời Phỏng Vấn ({candidateLetters.length})
              </h2>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0' }}>
                Toàn bộ thư thông báo phỏng vấn chính thức, lịch hẹn và thư kết quả xét duyệt từ Hội Đồng Tuyển Dụng HR
              </p>
            </div>
            <button
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px' }}
              onClick={() => currentUser?.id && fetchCandidateLetters(currentUser.id)}
            >
              <RefreshCw size={14} /> Làm Mới Hộp Thư
            </button>
          </div>

          {candidateLetters.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
              <Mail size={40} style={{ margin: '0 auto 10px', display: 'block', color: '#94a3b8' }} />
              <p style={{ fontWeight: 600 }}>Hộp thư hiện đang trống.</p>
              <p style={{ fontSize: '12px' }}>Khi hồ sơ của bạn được duyệt hoặc mời phỏng vấn, thư mời chi tiết sẽ xuất hiện ngay tại đây.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {candidateLetters.map((msg) => {
                const isCollapsed = collapsedLetterIds.includes(msg.id);
                return (
                <div
                  key={msg.id}
                  style={{
                    border: '1px solid #cbd5e1', borderRadius: '10px', padding: isCollapsed ? '12px 18px' : '18px',
                    background: msg.letter_type === 'invite' ? '#f0fdf4' : '#ffffff',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.03)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isCollapsed ? '0' : '8px', gap: '12px' }}>
                    <div>
                      <span className={`badge ${msg.letter_type === 'invite' ? 'badge-green' : 'badge-red'}`} style={{ fontSize: '11px', marginBottom: '4px', display: 'inline-block' }}>
                        {msg.letter_type === 'invite' ? '🎉 THƯ MỜI PHỎNG VẤN' : '🤝 THƯ THÔNG BÁO TỪ CHỐI'}
                      </span>
                      <h4 style={{ fontSize: '15px', fontWeight: 800, margin: '2px 0', color: '#0f172a' }}>
                        {msg.title}
                      </h4>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        Vị trí: <b>{msg.job_title}</b> • Mã hồ sơ: <code>{msg.candidate_code}</code> • Gửi bởi: {msg.sender_name}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ textAlign: 'right', fontSize: '11px', color: '#64748b' }}>
                        <div><b>Ngày gửi:</b> {formatVNDateTime(msg.created_at)}</div>
                        {msg.responded_at && (
                          <div style={{ color: '#16a34a', fontWeight: 700 }}>✓ Xác nhận: {formatVNDateTime(msg.responded_at)}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '12px', whiteSpace: 'nowrap' }}
                        onClick={() =>
                          setCollapsedLetterIds((prev) =>
                            isCollapsed ? prev.filter((id) => id !== msg.id) : [...prev, msg.id]
                          )
                        }
                      >
                        {isCollapsed ? '▼ Mở Xem Thư' : '▲ Đóng Thư'}
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <>
                      {msg.interview_time && (
                        <div style={{ display: 'flex', gap: '16px', margin: '10px 0', padding: '8px 12px', background: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '12px' }}>
                          <div>📅 <b>Lịch phỏng vấn:</b> {msg.interview_time}</div>
                          {msg.interview_location && <div>📍 <b>Địa điểm:</b> {msg.interview_location}</div>}
                        </div>
                      )}

                      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '13px', lineHeight: 1.55, color: '#334155', background: '#ffffff', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0', margin: '0 0 12px 0' }}>
                        {msg.content}
                      </pre>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '6px 12px', fontSize: '12px' }}
                          onClick={() => setCollapsedLetterIds((prev) => [...prev, msg.id])}
                        >
                          ▲ Đóng / Thu Gọn
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '6px 14px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', background: msg.letter_type === 'invite' ? '#16a34a' : '#2563eb' }}
                          onClick={() => setSelectedLetter(msg)}
                        >
                          <Eye size={14} /> Mở Thư Chi Tiết Đầy Đủ
                        </button>
                      </div>
                    </>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          CỔNG TUYỂN DỤNG & SÀNG LỌC (HR & ADMIN: STEPPER WIZARD 1 -> 4)
         ========================================================================= */}
      {isHR && activeTab === 'stepper' && (
        <>
          {/* THANH STEPPER WIZARD DẪN HƯỚNG MẠCH LẠC */}
          <div className="stepper-container" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 20px', marginBottom: '20px' }}>
            <div
              className={`step-item ${currentStep === 1 ? 'active' : currentStep > 1 ? 'done' : ''}`}
              onClick={() => setCurrentStep(1)}
              style={{ cursor: 'pointer' }}
            >
              <div className="step-number">{currentStep > 1 ? '✓' : '1'}</div>
              <span>Bước 1: Quản lý & Đăng lại JD</span>
            </div>
            <ChevronRight size={18} color="#cbd5e1" />

            <div
              className={`step-item ${currentStep === 2 ? 'active' : currentStep > 2 ? 'done' : ''}`}
              onClick={() => setCurrentStep(2)}
              style={{ cursor: 'pointer' }}
            >
              <div className="step-number">{currentStep > 2 ? '✓' : '2'}</div>
              <span>Bước 2: Nạp CV Hàng Loạt</span>
            </div>
            <ChevronRight size={18} color="#cbd5e1" />

            <div
              className={`step-item ${currentStep === 3 ? 'active' : currentStep > 3 ? 'done' : ''}`}
              onClick={() => setCurrentStep(3)}
              style={{ cursor: 'pointer' }}
            >
              <div className="step-number">{currentStep > 3 ? '✓' : '3'}</div>
              <span>Bước 3: Bảng Xếp Hạng &amp; Giải Trình</span>
            </div>
            <ChevronRight size={18} color="#cbd5e1" />

            <div
              className={`step-item ${currentStep === 4 ? 'active' : ''}`}
              onClick={() => setCurrentStep(4)}
              style={{ cursor: 'pointer' }}
            >
              <div className="step-number">4</div>
              <span>Bước 4: Quyết Định &amp; Gửi Thư</span>
            </div>
          </div>

          {/* BƯỚC 1: QUẢN LÝ TIN TUYỂN DỤNG */}
          {currentStep === 1 && (
            <div className="grid-2">
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h2 className="card-title" style={{ margin: 0, fontSize: '17px' }}>
                    <Plus size={20} color="#2563eb" />
                    {editingJobId ? 'Chỉnh Sửa Tin Tuyển Dụng' : 'Tạo Mới / Đăng Lại Tin Tuyển Dụng (JD)'}
                  </h2>
                  {editingJobId && (
                    <button
                      className="btn btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '12px' }}
                      onClick={() => {
                        setEditingJobId(null);
                        setJobTitle('');
                      }}
                    >
                      Hủy Sửa
                    </button>
                  )}
                </div>

                <form onSubmit={handleSaveJob}>
                  <div className="form-group">
                    <label className="form-label">Tiêu đề vị trí tuyển dụng</label>
                    <input
                      type="text"
                      className="form-control"
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                      placeholder="vd: Java Backend Fresher (Spring Boot / MySQL)"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Kỹ năng cốt lõi bắt buộc (Trọng số 50% - Có xét bằng chứng thực tế)
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                      {jobRequiredSkills.map((sk) => (
                        <span key={sk} className="badge badge-blue" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {sk}
                          <button
                            type="button"
                            style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#1e40af' }}
                            onClick={() => setJobRequiredSkills(jobRequiredSkills.filter((s) => s !== sk))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <select
                      className="form-control"
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                      onChange={(e) => {
                        if (e.target.value && !jobRequiredSkills.includes(e.target.value)) {
                          setJobRequiredSkills([...jobRequiredSkills, e.target.value]);
                        }
                      }}
                    >
                      <option value="">+ Chọn kỹ năng bắt buộc từ từ điển...</option>
                      {getAvailableSkillsList().map((sk) => (
                        <option key={sk.id} value={sk.id}>
                          {sk.name} ({sk.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Kỹ năng ưu tiên cộng điểm (Trọng số 20% - Tự chuẩn hóa lại nếu trống)
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                      {jobPreferredSkills.map((sk) => (
                        <span key={sk} className="badge badge-yellow" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {sk}
                          <button
                            type="button"
                            style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#854d0e' }}
                            onClick={() => setJobPreferredSkills(jobPreferredSkills.filter((s) => s !== sk))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <select
                      className="form-control"
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                      onChange={(e) => {
                        if (e.target.value && !jobPreferredSkills.includes(e.target.value)) {
                          setJobPreferredSkills([...jobPreferredSkills, e.target.value]);
                        }
                      }}
                    >
                      <option value="">+ Chọn kỹ năng ưu tiên từ từ điển...</option>
                      {getAvailableSkillsList().map((sk) => (
                        <option key={sk.id} value={sk.id}>
                          {sk.name} ({sk.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Mô tả trách nhiệm & Dự án yêu cầu (Phục vụ đo ngữ nghĩa s3 = 30%)
                    </label>
                    <textarea
                      className="form-control"
                      rows={4}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
                      value={jobReqText}
                      onChange={(e) => setJobReqText(e.target.value)}
                      required
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '12px' }}>
                    {editingJobId ? 'Lưu Thay Đổi JD' : 'Đăng Tin Tuyển Dụng Mới'}
                  </button>
                </form>
              </div>

              {/* Danh sách JD hiện có kèm chức năng Clone & Repost */}
              <div className="card">
                <h2 className="card-title" style={{ fontSize: '17px' }}>
                  <Briefcase size={20} color="#2563eb" />
                  Danh Sách Tin Tuyển Dụng Đã Tạo ({jobs.length})
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '520px', overflowY: 'auto' }}>
                  {jobs.map((j) => (
                    <div
                      key={j.id}
                      style={{
                        padding: '16px',
                        borderRadius: '10px',
                        border: selectedJobId === j.id ? '2px solid #2563eb' : '1px solid #e2e8f0',
                        background: selectedJobId === j.id ? '#f0f9ff' : '#ffffff'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <span style={{ fontSize: '12px', color: '#64748b' }}>Mã đợt tuyển: #{j.id}</span>
                          <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '2px 0 6px' }}>{j.title}</h3>
                        </div>
                        <span className={`badge ${j.status === 'ACTIVE' ? 'badge-green' : 'badge-yellow'}`}>
                          {j.status === 'ACTIVE' ? 'Đang Mở' : 'Tạm Đóng'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '8px 0' }}>
                        {(j.required_skills || []).map((sk) => (
                          <span key={sk} className="badge badge-blue" style={{ fontSize: '10px', padding: '2px 6px' }}>
                            {sk}
                          </span>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: '10px', borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
                        <button
                          className="btn btn-primary"
                          style={{ padding: '6px 12px', fontSize: '12px' }}
                          onClick={() => {
                            setSelectedJobId(j.id);
                            setCurrentStep(2);
                          }}
                        >
                          Chọn Tuyển Đợt Này →
                        </button>
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px' }}
                          onClick={() => handleCloneJob(j)}
                          title="Tạo đợt tuyển dụng mới từ JD này"
                        >
                          <Copy size={13} /> Đăng Lại (Clone)
                        </button>
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px' }}
                          onClick={() => handleEditJob(j)}
                        >
                          Sửa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* BƯỚC 2: NẠP CV HÀNG LOẠT */}
          {currentStep === 2 && (
            <div className="card">
              {/* Mục 1: Hộp thư nhận hồ sơ trực tuyến từ Ứng viên */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#1e3a8a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      📥 Hồ Sơ Ứng Tuyển Mới Nhận Chờ Duyệt ({pendingApps.length})
                    </h3>
                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                      Các hồ sơ do ứng viên nộp trực tuyến qua cổng thông tin. Bạn có thể chọn từng hồ sơ hoặc nạp toàn bộ vào bộ lọc AI.
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '12px' }}
                      onClick={fetchPendingApplications}
                    >
                      <RefreshCw size={13} /> Làm Mới
                    </button>
                    {pendingApps.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '6px 12px', fontSize: '12px' }}
                          onClick={() => {
                            if (selectedPendingAppIds.length === pendingApps.length) {
                              setSelectedPendingAppIds([]);
                            } else {
                              setSelectedPendingAppIds(pendingApps.map((a) => a.id));
                            }
                          }}
                        >
                          {selectedPendingAppIds.length === pendingApps.length ? 'Bỏ Chọn Hết' : 'Chọn Tất Cả'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '6px 14px', fontSize: '12px', background: '#16a34a' }}
                          disabled={isIngestingPending || selectedPendingAppIds.length === 0}
                          onClick={() => handleBatchIngest(false)}
                        >
                          Nạp {selectedPendingAppIds.length} Hồ Sơ Đã Chọn →
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '6px 14px', fontSize: '12px', background: '#2563eb' }}
                          disabled={isIngestingPending}
                          onClick={() => handleBatchIngest(true)}
                        >
                          ⚡ Tự Động Nạp Toàn Bộ ({pendingApps.length}) →
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {pendingApps.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '13px' }}>
                    Hiện chưa có hồ sơ nào nộp trực tuyến chờ duyệt. Bạn có thể kéo thả tệp CV trực tiếp bên dưới để nạp thủ công.
                  </div>
                ) : (
                  <table className="data-table" style={{ marginTop: '10px' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '40px', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={selectedPendingAppIds.length === pendingApps.length && pendingApps.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedPendingAppIds(pendingApps.map((a) => a.id));
                              else setSelectedPendingAppIds([]);
                            }}
                          />
                        </th>
                        <th>Mã Hồ Sơ</th>
                        <th>Tên Tệp CV</th>
                        <th>Họ Tên Ứng Viên</th>
                        <th>Thông Tin Liên Hệ</th>
                        <th>Thời Gian Nộp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingApps.map((app) => (
                        <tr key={app.id}>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={selectedPendingAppIds.includes(app.id)}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedPendingAppIds([...selectedPendingAppIds, app.id]);
                                else setSelectedPendingAppIds(selectedPendingAppIds.filter((id) => id !== app.id));
                              }}
                            />
                          </td>
                          <td><code>{app.candidate_code}</code></td>
                          <td style={{ fontWeight: 600 }}>{app.original_filename}</td>
                          <td>{app.candidate_name || 'Ứng viên tự do'}</td>
                          <td style={{ fontSize: '12px', color: '#64748b' }}>
                            {app.candidate_email || app.candidate_phone ? `${app.candidate_email || ''} ${app.candidate_phone ? '• ' + app.candidate_phone : ''}` : 'Chưa có'}
                          </td>
                          <td style={{ fontSize: '12px', color: '#64748b' }}>
                            {new Date(app.created_at).toLocaleTimeString('vi-VN')} {new Date(app.created_at).toLocaleDateString('vi-VN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div style={{ marginBottom: '20px' }}>
                <span style={{ fontSize: '13px', color: '#64748b' }}>Đang chọn vị trí tuyển dụng:</span>
                <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '4px 0 8px', color: '#1e3a8a' }}>
                  {jobs.find((j) => j.id === selectedJobId)?.title || 'Chưa chọn JD'}
                </h2>
                <div style={{ padding: '10px 14px', background: '#eff6ff', borderRadius: '8px', border: '1px solid #bfdbfe', fontSize: '13px', color: '#1e40af' }}>
                  ℹ️ <b>Tiêu chuẩn dữ liệu:</b> Chỉ nhận file văn bản có thể trích xuất cấu trúc văn bản (PDF text layer hoặc DOCX). Không sử dụng ảnh chụp scan để đảm bảo kết quả trích xuất ngữ cảnh chính xác tuyệt đối.
                </div>
              </div>

              <div
                style={{
                  border: '2px dashed #94a3b8',
                  borderRadius: '12px',
                  padding: '40px 20px',
                  textAlign: 'center',
                  background: '#f8fafc',
                  marginBottom: '20px'
                }}
              >
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx"
                  id="batch-cv-upload"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files) {
                      setSelectedFiles(Array.from(e.target.files));
                    }
                  }}
                />
                <label htmlFor="batch-cv-upload" style={{ cursor: 'pointer' }}>
                  <UploadCloud size={48} color="#2563eb" style={{ margin: '0 auto 12px', display: 'block' }} />
                  <span style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                    Kéo thả hoặc Bấm vào đây để chọn các tệp CV (PDF / DOCX)
                  </span>
                  <p style={{ fontSize: '13px', color: '#64748b', marginTop: '6px' }}>
                    Có thể chọn một hoặc nhiều hồ sơ cùng lúc để AI tự động trích xuất và chấm điểm hàng loạt
                  </p>
                </label>
              </div>

              {selectedFiles.length > 0 && (
                <div style={{ marginBottom: '20px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '8px' }}>
                    Danh sách tệp đã chọn ({selectedFiles.length}):
                  </h4>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {selectedFiles.map((file, idx) => (
                      <span key={idx} className="badge badge-blue" style={{ padding: '6px 10px', fontSize: '12px' }}>
                        📄 {file.name} ({(file.size / 1024).toFixed(1)} KB)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '12px' }}>
                <button
                  className="btn btn-primary"
                  disabled={isProcessing || selectedFiles.length === 0}
                  onClick={handleBatchUpload}
                  style={{ padding: '12px 24px', fontSize: '14px' }}
                >
                  {isProcessing ? 'AI đang bóc tách và chấm điểm...' : `Bắt Đầu Sàng Lọc ${selectedFiles.length} Hồ Sơ →`}
                </button>
                <button className="btn btn-secondary" onClick={() => setCurrentStep(1)}>
                  ← Quay lại Bước 1
                </button>
              </div>
            </div>
          )}

          {/* BƯỚC 3: BẢNG XẾP HẠNG AI SÀNG LỌC & XAI */}
          {currentStep === 3 && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    <Award size={20} color="#2563eb" />
                    Bảng Xếp Hạng Ứng Viên Ẩn Danh (Đã Chấm Điểm)
                  </h2>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0' }}>
                    Đã ẩn danh thông tin cá nhân. Điểm phù hợp = 50% Kỹ Năng Cốt Lõi + 20% Kỹ Năng Ưu Tiên + 30% Độ Khớp Dự Án
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn btn-secondary" onClick={() => selectedJobId && fetchRankings(selectedJobId)}>
                    <RefreshCw size={14} /> Làm Mới
                  </button>
                  <button className="btn btn-primary" onClick={() => setCurrentStep(4)}>
                    Xem Báo Cáo & Quyết Định Tuyển Dụng →
                  </button>
                </div>
              </div>

              {rankings.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                  <Info size={36} style={{ margin: '0 auto 8px', display: 'block', color: '#94a3b8' }} />
                  <p>Chưa có hồ sơ nào được nạp cho vị trí này. Hãy qua <b>Bước 2</b> để nạp CV!</p>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ whiteSpace: 'nowrap' }}>Hạng</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Mã Hồ Sơ</th>
                      <th>Tên Ứng Viên / Tệp CV</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Cốt Lõi (50%)</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Ưu Tiên (20%)</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Dự Án (30%)</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Điểm</th>
                      <th>Cảnh Báo</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Ngày Nhận / Trả KQ</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Trạng Thái</th>
                      <th style={{ whiteSpace: 'nowrap' }}>Hành Động</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankings.map((c, idx) => (
                      <tr key={`${c.candidate_code}-${c.eval_id || idx}`}>
                        <td style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>#{idx + 1}</td>
                        <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}><code>{c.candidate_code}</code></td>
                        <td style={{ fontSize: '13px', color: '#334155', minWidth: '190px' }}>
                          {c.candidate_name && <div style={{ fontWeight: 700, color: '#0f172a' }}>{c.candidate_name}</div>}
                          <div style={{ fontSize: '12px', color: '#64748b' }}>{c.original_filename}</div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="badge badge-blue">
                            {((c.scores?.s1_required_skills ?? 0) * 100).toFixed(0)}%
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="badge badge-yellow">
                            {((c.scores?.s2_preferred_skills ?? 0) * 100).toFixed(0)}%
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="badge badge-green">
                            {((c.scores?.s3_semantic_match ?? 0) * 100).toFixed(0)}%
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              fontSize: '15px',
                              fontWeight: 800,
                              color: (c.total_score_S || 0) >= 75 ? '#16a34a' : (c.total_score_S || 0) >= 50 ? '#ca8a04' : '#dc2626'
                            }}
                          >
                            {c.total_score_S} / 100
                          </span>
                        </td>
                        <td>
                          {renderCandidateWarnings(c)}
                        </td>
                        <td style={{ fontSize: '11px', color: '#475569', whiteSpace: 'nowrap' }}>
                          <div><b>Nhận:</b> {formatVNDateTime(c.submitted_at || c.evaluated_at)}</div>
                          <div style={{ color: '#2563eb' }}><b>Chấm:</b> {formatVNDateTime(c.evaluated_at)}</div>
                          {c.decision_at ? (
                            <div style={{ color: c.status === 'REJECTED' ? '#dc2626' : '#16a34a', fontWeight: 700 }}>
                              <b>Trả KQ:</b> {formatVNDateTime(c.decision_at)}
                            </div>
                          ) : (
                            <div style={{ color: '#94a3b8' }}><b>Trả KQ:</b> Chờ duyệt</div>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            className={`badge ${
                              c.status === 'SHORTLISTED'
                                ? 'badge-green'
                                : c.status === 'INVITED'
                                ? 'badge-blue'
                                : c.status === 'REJECTED'
                                ? 'badge-red'
                                : 'badge-yellow'
                            }`}
                          >
                            {c.status === 'SHORTLISTED'
                              ? 'Đã Chọn PV'
                              : c.status === 'INVITED'
                              ? 'Đã Mời PV'
                              : c.status === 'REJECTED'
                              ? 'Từ Chối'
                              : 'Đã Chấm'}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'nowrap' }}>
                            <button
                              className="btn btn-secondary"
                              style={{ padding: '5px 10px', fontSize: '12px', whiteSpace: 'nowrap' }}
                              onClick={() => openXaiPanel(c)}
                              title="Xem giải trình bằng chứng AI"
                            >
                              <Eye size={13} /> Bằng Chứng
                            </button>
                            <button
                              className="btn btn-secondary"
                              style={{ padding: '5px 10px', fontSize: '12px', background: '#f8fafc', whiteSpace: 'nowrap' }}
                              onClick={() => openCvPanel(c)}
                              title="Xem lại toàn văn CV đã ẩn danh"
                            >
                              <FileText size={13} /> Xem CV
                            </button>
                            {c.eval_id && (
                              <>
                                <button
                                  className="btn btn-primary"
                                  style={{
                                    padding: '5px 10px',
                                    fontSize: '12px',
                                    background: c.status === 'SHORTLISTED' || c.status === 'INVITED' ? '#15803d' : '#16a34a',
                                    whiteSpace: 'nowrap'
                                  }}
                                  onClick={() => handleStatusChange(c.eval_id!, 'SHORTLISTED')}
                                  title="Chọn ứng viên vào vòng phỏng vấn"
                                >
                                  Chọn PV
                                </button>
                                <button
                                  className="btn btn-secondary"
                                  style={{
                                    padding: '5px 10px',
                                    fontSize: '12px',
                                    background: c.status === 'REJECTED' ? '#dc2626' : '#fef2f2',
                                    color: c.status === 'REJECTED' ? '#ffffff' : '#dc2626',
                                    borderColor: '#fca5a5',
                                    whiteSpace: 'nowrap'
                                  }}
                                  onClick={() => handleStatusChange(c.eval_id!, 'REJECTED')}
                                  title="Đánh dấu từ chối hồ sơ"
                                >
                                  Từ Chối
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          )}

          {/* BƯỚC 4: QUYẾT ĐỊNH TUYỂN DỤNG, BÁO CÁO & MẪU EMAIL */}
          {currentStep === 4 && (
            <div>
              {/* Thẻ Thống kê nhanh */}
              {stats && (
                <div className="kpi-grid">
                  <div className="kpi-card">
                    <span style={{ fontSize: '13px', color: '#64748b' }}>Tổng Ứng Viên Sàng Lọc</span>
                    <span className="kpi-value">{stats.total_candidates}</span>
                    <span style={{ fontSize: '12px', color: '#16a34a' }}>Đã hoàn tất phân tích</span>
                  </div>

                  <div className="kpi-card">
                    <span style={{ fontSize: '13px', color: '#64748b' }}>Điểm Phù Hợp Trung Bình</span>
                    <span className="kpi-value" style={{ color: '#2563eb' }}>{stats.average_score} / 100</span>
                    <span style={{ fontSize: '12px', color: '#64748b' }}>Độ khớp yêu cầu tuyển dụng</span>
                  </div>

                  <div className="kpi-card">
                    <span style={{ fontSize: '13px', color: '#64748b' }}>Hồ Sơ Tiềm Năng (Từ 50 điểm)</span>
                    <span className="kpi-value" style={{ color: '#16a34a' }}>
                      {(stats.distribution?.excellent || 0) + (stats.distribution?.potential || 0)}
                    </span>
                    <span style={{ fontSize: '12px', color: '#16a34a' }}>
                      {((stats.distribution?.excellent_pct || 0) + (stats.distribution?.potential_pct || 0)).toFixed(1)}% đạt chuẩn
                    </span>
                  </div>

                  <div className="kpi-card">
                    <span style={{ fontSize: '13px', color: '#64748b' }}>Cảnh Báo Bất Thường</span>
                    <span className="kpi-value" style={{ color: '#dc2626' }}>{stats.suspicious_count}</span>
                    <span style={{ fontSize: '12px', color: '#dc2626' }}>Nghi vấn nhồi từ khóa</span>
                  </div>
                </div>
              )}

              {/* Bảng Duyệt Quyết Định & Thao Tác */}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    <Briefcase size={20} color="#2563eb" />
                    Danh Sách Quyết Định & Gửi Email Tuyển Dụng
                  </h2>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="btn btn-secondary" onClick={handleExportCSV}>
                      <Download size={14} /> Xuất Báo Cáo CSV
                    </button>
                  </div>
                </div>

                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Hạng</th>
                      <th>Mã Ứng Viên</th>
                      <th>Điểm Phù Hợp</th>
                      <th>Cảnh Báo Sai Phạm</th>
                      <th>Trạng Thái Tuyển Dụng</th>
                      <th>Chuyển Trạng Thái</th>
                      <th>Thư Tuyển Dụng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankings.map((c, idx) => (
                      <tr key={c.candidate_code || idx}>
                        <td style={{ fontWeight: 800 }}>#{idx + 1}</td>
                        <td style={{ fontWeight: 700 }}><code>{c.candidate_code}</code></td>
                        <td>
                          <span style={{ fontWeight: 800, fontSize: '15px' }}>{c.total_score_S} / 100</span>
                        </td>
                        <td>
                          {renderCandidateWarnings(c)}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              c.status === 'SHORTLISTED'
                                ? 'badge-green'
                                : c.status === 'INVITED'
                                ? 'badge-blue'
                                : c.status === 'REJECTED'
                                ? 'badge-red'
                                : 'badge-yellow'
                            }`}
                          >
                            {c.status === 'SHORTLISTED'
                              ? 'Đã Chọn PV'
                              : c.status === 'INVITED'
                              ? 'Đã Mời PV'
                              : c.status === 'REJECTED'
                              ? 'Từ Chối'
                              : 'Đã Chấm'}
                          </span>
                        </td>
                        <td>
                          <select
                            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                            value={c.status || 'SCORED'}
                            onChange={(e) => c.eval_id && handleStatusChange(c.eval_id, e.target.value)}
                          >
                            <option value="SCORED">ĐÃ CHẤM (SCORED)</option>
                            <option value="SHORTLISTED">CHỌN PHỎNG VẤN (SHORTLISTED)</option>
                            <option value="INVITED">ĐÃ GỬI MAIL (INVITED)</option>
                            <option value="REJECTED">TỪ CHỐI (REJECTED)</option>
                          </select>
                        </td>
                        <td>
                          <button
                            className="btn btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                            onClick={() => openEmailModal(c)}
                          >
                            <Mail size={13} /> Soạn / Gửi Thư
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* =========================================================================
          TAB BẢNG XẾP HẠNG & ĐỐI SÁNH THUẬT TOÁN (SMART ATS VS BM25)
         ========================================================================= */}
      {activeTab === 'experiments' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* KHỐI 1: KIỂM CHỨNG ĐỘ CHÍNH XÁC (>80%) SO VỚI CHUYÊN GIA & MACHINE LEARNING */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  <Award size={20} color="#16a34a" />
                  Đối Chiếu Độ Chính Xác Thuật Toán Với Chuẩn Chuyên Gia
                </h2>
                <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0' }}>
                  So sánh trực tiếp kết quả xếp hạng của Smart ATS và Baseline BM25Plus trên tập dữ liệu có nhãn chuẩn chuyên gia
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <select
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600 }}
                  value={benchmarkKey}
                  onChange={(e) => setBenchmarkKey(e.target.value as 'java_backend' | 'nodejs_python_backend')}
                >
                  <option value="java_backend">Bộ chuẩn: Java Backend Fresher</option>
                  <option value="nodejs_python_backend">Bộ chuẩn: Node.js &amp; Python Backend</option>
                </select>
              </div>
            </div>

            {accuracyReport && (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
                  <div style={{ background: '#f0fdf4', border: '1px solid #86efac', padding: '14px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '11px', color: '#166534', fontWeight: 700 }}>Accuracy (Độ Chính Xác)</div>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#15803d' }}>{accuracyReport.metrics.accuracy_pct}%</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>{accuracyReport.total_samples} CV chuẩn chuyên gia</div>
                  </div>
                  <div style={{ background: '#eff6ff', border: '1px solid #93c5fd', padding: '14px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '11px', color: '#1e40af', fontWeight: 700 }}>Precision (Độ Chuẩn)</div>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#1d4ed8' }}>{accuracyReport.metrics.precision_pct}%</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Không chọn nhầm CV kém</div>
                  </div>
                  <div style={{ background: '#fefce8', border: '1px solid #fde047', padding: '14px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '11px', color: '#854d0e', fontWeight: 700 }}>Recall (Độ Phủ)</div>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#ca8a04' }}>{accuracyReport.metrics.recall_pct}%</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Không bỏ sót ứng viên đạt</div>
                  </div>
                  <div style={{ background: '#f5f3ff', border: '1px solid #c4b5fd', padding: '14px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '11px', color: '#5b21b6', fontWeight: 700 }}>NDCG@5 (Smart ATS vs BM25)</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#6d28d9' }}>{accuracyReport.metrics.ndcg5_smart_ats_pct}%</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>BM25Plus: {accuracyReport.metrics.ndcg5_bm25_pct}% (+{accuracyReport.metrics.ndcg5_gain_pct}%)</div>
                  </div>
                </div>

                {/* Bố Cục 2 Bên So Sánh Trực Tiếp: Smart ATS (Trái) vs Chuẩn Chuyên Gia & BM25 (Phải) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                  {/* Cột Trái: Kết quả Smart ATS vs Nhãn Chuyên Gia */}
                  <div style={{ border: '1px solid #bbf7d0', borderRadius: '10px', padding: '14px', background: '#f0fdf4' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#166534', marginBottom: '10px' }}>
                      ✅ Bảng Xếp Hạng Smart ATS (Theo Bằng Chứng &amp; Ngữ Nghĩa)
                    </div>
                    <div style={{ overflowX: 'auto', background: '#ffffff', borderRadius: '8px', border: '1px solid #dcfce7' }}>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Hạng</th>
                            <th>Hồ Sơ CV</th>
                            <th style={{ whiteSpace: 'nowrap' }}>Điểm ATS</th>
                            <th style={{ whiteSpace: 'nowrap' }}>Chuẩn Chuyên Gia</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(accuracyReport.details || []).map((row: any, idx: number) => (
                            <tr key={row.filename || idx}>
                              <td style={{ fontWeight: 800 }}>#{idx + 1}</td>
                              <td style={{ fontSize: '12px', fontWeight: 600 }}>{row.filename}</td>
                              <td style={{ fontWeight: 800, color: row.smart_score >= 50 ? '#16a34a' : '#dc2626', whiteSpace: 'nowrap' }}>
                                {row.smart_score}
                              </td>
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <span className={`badge ${row.expected_pass ? 'badge-blue' : 'badge-yellow'}`}>
                                  {row.expected_pass ? `Đạt (${row.expert_relevance}/3)` : `Loại (${row.expert_relevance}/3)`}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Cột Phải: Biểu Đồ So Sánh Chỉ Số Thuật Toán */}
                  <div style={{ border: '1px solid #bfdbfe', borderRadius: '10px', padding: '14px', background: '#eff6ff' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#1e40af', marginBottom: '10px' }}>
                      📊 So Sánh Hiệu Năng (Smart ATS vs BM25Plus)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: '#ffffff', padding: '14px', borderRadius: '8px', border: '1px solid #dbeafe' }}>
                      {[
                        { label: 'Accuracy (Độ chính xác Smart ATS)', val: accuracyReport.metrics.accuracy_pct, color: '#16a34a' },
                        { label: 'Precision (Độ chuẩn lọc đạt)', val: accuracyReport.metrics.precision_pct, color: '#2563eb' },
                        { label: 'Recall (Độ phủ ứng viên đạt)', val: accuracyReport.metrics.recall_pct, color: '#eab308' },
                        { label: 'F1-Score (Tổng hợp)', val: accuracyReport.metrics.f1_score_pct, color: '#7c3aed' },
                        { label: 'NDCG@5 — Smart ATS (Đề xuất)', val: accuracyReport.metrics.ndcg5_smart_ats_pct, color: '#059669' },
                        { label: 'NDCG@5 — BM25Plus (Truyền thống)', val: accuracyReport.metrics.ndcg5_bm25_pct, color: '#64748b' }
                      ].map((bar) => (
                        <div key={bar.label} style={{ display: 'grid', gridTemplateColumns: '210px 1fr 52px', alignItems: 'center', gap: '10px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 600, color: '#334155' }}>{bar.label}</span>
                          <div style={{ background: '#e2e8f0', borderRadius: '999px', height: '12px', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, Math.max(0, bar.val))}%`, background: bar.color, height: '100%', borderRadius: '999px' }} />
                          </div>
                          <span style={{ fontSize: '12px', fontWeight: 800, color: bar.color, textAlign: 'right' }}>{bar.val}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

          <div style={{ borderTop: '1px solid #e2e8f0', marginTop: '20px', paddingTop: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Award size={18} color="#2563eb" />
                Bảng Đối Sánh Thứ Hạng Chi Tiết Trên JD Thực Tế (Smart ATS vs BM25Plus)
              </h3>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '4px 0 0' }}>
                So sánh trực tiếp thứ hạng trên tin tuyển dụng đang chọn và phát hiện các trường hợp nhồi từ khóa gian lận
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {jobs.length > 0 && (
                <select
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 600 }}
                  value={selectedJobId || ''}
                  onChange={(e) => {
                    const newId = Number(e.target.value);
                    setSelectedJobId(newId);
                    setCompData(null);
                  }}
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      #{j.id} - {j.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {compData ? (
            <div>
              {/* Thẻ Kết Quả Chỉ Số Xếp Hạng */}
              {(() => {
                const ndcgSmart = compData.ndcg5_smart_ats ?? (compData.metrics?.ndcg_smart_ats ? compData.metrics.ndcg_smart_ats * 100 : 0);
                const ndcgBM25 = compData.ndcg5_bm25 ?? (compData.metrics?.ndcg_bm25 ? compData.metrics.ndcg_bm25 * 100 : 0);
                const ndcgDiff = compData.ndcg5_improvement ?? (ndcgSmart - ndcgBM25);
                const compTable = compData.comparison_table || compData.candidates || [];

                return (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '20px' }}>
                      <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '16px', borderRadius: '10px' }}>
                        <span style={{ fontSize: '12px', color: '#166534', fontWeight: 600 }}>Độ Chuẩn Xác Xếp Hạng (Smart ATS)</span>
                        <div style={{ fontSize: '24px', fontWeight: 800, color: '#15803d' }}>
                          {Number.isFinite(ndcgSmart) ? ndcgSmart.toFixed(2) : '0.00'}%
                        </div>
                        <span style={{ fontSize: '12px', color: '#166534' }}>Xét bằng chứng thực tế & ngữ cảnh dự án</span>
                      </div>

                      <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: '16px', borderRadius: '10px' }}>
                        <span style={{ fontSize: '12px', color: '#1e40af', fontWeight: 600 }}>Xếp Hạng Truyền Thống (BM25)</span>
                        <div style={{ fontSize: '24px', fontWeight: 800, color: '#1d4ed8' }}>
                          {Number.isFinite(ndcgBM25) ? ndcgBM25.toFixed(2) : '0.00'}%
                        </div>
                        <span style={{ fontSize: '12px', color: '#1e40af' }}>Tần suất từ khóa thô truyền thống</span>
                      </div>

                      <div style={{ background: '#fefce8', border: '1px solid #fef08a', padding: '16px', borderRadius: '10px' }}>
                        <span style={{ fontSize: '12px', color: '#854d0e', fontWeight: 600 }}>Mức Cải Thiện Hiệu Quả</span>
                        <div style={{ fontSize: '24px', fontWeight: 800, color: '#a16207' }}>
                          {ndcgDiff > 0 ? '+' : ''}{Number.isFinite(ndcgDiff) ? ndcgDiff.toFixed(2) : '0.00'}%
                        </div>
                        <span style={{ fontSize: '12px', color: '#854d0e' }}>Loại trừ hiệu ứng nhồi từ khóa gian lận</span>
                      </div>
                    </div>

                    {/* Bảng so sánh thứ hạng chi tiết */}
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Mã Ứng Viên</th>
                          <th>Hạng Smart ATS</th>
                          <th>Điểm Smart ATS</th>
                          <th>Hạng BM25</th>
                          <th>Điểm BM25</th>
                          <th>Biến Động Thứ Hạng</th>
                          <th>Phân Tích & Đối Chứng Năng Lực</th>
                          <th style={{ textAlign: 'center' }}>Hồ Sơ & Bằng Chứng</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compTable.length === 0 ? (
                          <tr>
                            <td colSpan={8} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                              Chưa có ứng viên nào được nạp vào vị trí này để so sánh.
                            </td>
                          </tr>
                        ) : (
                          compTable.map((c: any) => {
                            const smartRank = c.smart_rank ?? c.rank_smart_ats ?? 0;
                            const smartScore = c.smart_score ?? c.score_smart_ats ?? 0;
                            const bm25Rank = c.bm25_rank ?? c.rank_bm25 ?? 0;
                            const bm25Score = c.bm25_score ?? c.score_bm25 ?? 0;
                            const rankDelta = c.rank_delta ?? (bm25Rank - smartRank);
                            const isStuffed = c.is_stuffed ?? c.is_keyword_stuffed ?? false;
                            const matchedCand = rankings.find(rk => rk.candidate_code === c.candidate_code);

                            return (
                              <tr key={c.candidate_code}>
                                <td style={{ fontWeight: 700 }}><code>{c.candidate_code}</code></td>
                                <td style={{ fontWeight: 800, color: '#16a34a' }}>#{smartRank}</td>
                                <td style={{ fontWeight: 700 }}>{smartScore}</td>
                                <td style={{ fontWeight: 800, color: '#2563eb' }}>#{bm25Rank}</td>
                                <td>{bm25Score}</td>
                                <td>
                                  <span
                                    className={`badge ${
                                      rankDelta < 0 ? 'badge-red' : rankDelta > 0 ? 'badge-green' : 'badge-yellow'
                                    }`}
                                  >
                                    {rankDelta < 0
                                      ? `Bị hạ ${Math.abs(rankDelta)} bậc`
                                      : rankDelta > 0
                                      ? `Tăng ${rankDelta} bậc`
                                      : 'Giữ nguyên'}
                                  </span>
                                </td>
                                <td style={{ fontSize: '12px', maxWidth: '320px' }}>
                                  {isStuffed ? (
                                    <span style={{ color: '#dc2626', fontWeight: 600 }}>
                                      ⚠️ Bẫy nhồi từ: BM25 chấm điểm cao do lặp từ khóa, nhưng Smart ATS hạ thứ hạng do phần dự án không có bằng chứng thực tế.
                                    </span>
                                  ) : (
                                    <span style={{ color: '#16a34a' }}>
                                      ✓ Xếp hạng tự nhiên phù hợp với năng lực và bằng chứng dự án.
                                    </span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  {matchedCand ? (
                                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                                      <button
                                        className="btn btn-secondary"
                                        style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                        onClick={() => openXaiPanel(matchedCand)}
                                        title="Xem giải trình bằng chứng AI"
                                      >
                                        <Eye size={12} /> Bằng Chứng
                                      </button>
                                      <button
                                        className="btn btn-secondary"
                                        style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px', background: '#f8fafc' }}
                                        onClick={() => openCvPanel(matchedCand)}
                                        title="Xem lại nội dung CV"
                                      >
                                        <FileText size={12} /> Xem CV
                                      </button>
                                    </div>
                                  ) : (
                                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>-</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </>
                );
              })()}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
              <p>Đang tải dữ liệu đối sánh thuật toán cho vị trí tuyển dụng...</p>
            </div>
          )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB QUẢN TRỊ NGƯỜI DÙNG & PHÂN QUYỀN (ADMIN)
         ========================================================================= */}
      {isAdmin && activeTab === 'users' && (
        <div className="grid-2">
          {/* Form thêm người dùng */}
          <div className="card">
            <h2 className="card-title" style={{ fontSize: '17px' }}>
              <Users size={20} color="#2563eb" />
              Thêm Tài Khoản Nội Bộ
            </h2>
            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Vai trò tài khoản</label>
                <select
                  className="form-control"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as any)}
                >
                                    <option value="hr">Hội Đồng Tuyển Dụng (HR)</option>
                  <option value="candidate">Ứng Viên (Candidate)</option>
                </select>
              </div>

              <div>
                <label className="form-label">Họ và tên</label>
                <input
                  type="text"
                  className="form-control"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  placeholder="Trần Thị B"
                  required
                  value={newUserData.full_name}
                  onChange={(e) => setNewUserData({ ...newUserData, full_name: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Tên đăng nhập</label>
                <input
                  type="text"
                  className="form-control"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  placeholder="tranthib"
                  required
                  value={newUserData.username}
                  onChange={(e) => setNewUserData({ ...newUserData, username: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Email</label>
                <input
                  type="email"
                  className="form-control"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  placeholder="b@congty.com"
                  required
                  value={newUserData.email}
                  onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Số điện thoại</label>
                <input
                  type="text"
                  className="form-control"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  placeholder="0987654321"
                  required
                  value={newUserData.phone}
                  onChange={(e) => setNewUserData({ ...newUserData, phone: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Mật khẩu</label>
                <input
                  type="password"
                  className="form-control"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  placeholder="hr123456"
                  required
                  value={newUserData.password}
                  onChange={(e) => setNewUserData({ ...newUserData, password: e.target.value })}
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ marginTop: '8px' }}>
                Tạo Tài Khoản
              </button>
            </form>
          </div>

          {/* Danh sách người dùng hiện có */}
          <div className="card">
            <h2 className="card-title" style={{ fontSize: '17px' }}>
              <ShieldCheck size={20} color="#2563eb" />
              Danh Sách Người Dùng & Phân Cấp An Toàn ({usersList.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '520px', overflowY: 'auto' }}>
              {usersList.map((u) => (
                <div
                  key={u.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontWeight: 700, fontSize: '14px' }}>{u.full_name}</span>
                      <span
                        className={`badge ${
                          u.role === 'admin'
                            ? 'badge-red'
                            : u.role === 'hr'
                            ? 'badge-green'
                            : 'badge-yellow'
                        }`}
                        style={{ fontSize: '10px' }}
                      >
                        {u.role.toUpperCase()}
                      </span>
                      {u.is_system_admin && (
                        <span style={{ fontSize: '10px', color: '#b91c1c', fontWeight: 800 }}>[BẤT KHẢ XÂM PHẠM]</span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                      @{u.username} • {u.phone} • {u.email}
                    </div>
                  </div>

                  <div>
                    {!u.is_system_admin && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '11px', color: '#dc2626' }}
                        onClick={() => handleDeleteUser(u.id)}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
        </main>
      </div>

      {/* =====================================================================
          3. CỘT PHẢI: TỔNG QUAN NHANH, TRẠNG THÁI ML & HOẠT ĐỘNG GẦN ĐÂY
         ===================================================================== */}
      {showRightPanel && (
        <aside style={{
          width: '296px', flexShrink: 0,
          background: isDark ? 'rgba(15, 23, 42, 0.92)' : '#ffffff',
          borderLeft: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0',
          color: isDark ? '#f1f5f9' : '#0f172a',
          padding: '18px 16px', display: 'flex', flexDirection: 'column', gap: '16px',
          position: 'sticky', top: 0, height: '100vh', overflowY: 'auto'
        }}>
          {/* Tổng quan nhanh */}
          <div style={{ background: isDark ? '#0b1324' : '#f8fafc', border: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: isDark ? '#f1f5f9' : '#0f172a', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              📊 Tổng Quan Nhanh
            </div>
            {!isCandidate ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ background: isDark ? '#1e293b' : '#ffffff', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Chờ Duyệt</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#f59e0b' }}>{pendingApps.length}</div>
                </div>
                <div style={{ background: isDark ? '#1e293b' : '#ffffff', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Đã Chấm JD</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: isDark ? '#38bdf8' : '#2563eb' }}>{rankings.length}</div>
                </div>
                <div style={{ background: isDark ? '#1e293b' : '#ffffff', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Đạt / Mời PV</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#22c55e' }}>
                    {rankings.filter((r) => r.status === 'SHORTLISTED' || r.status === 'INVITED').length}
                  </div>
                </div>
                <div style={{ background: isDark ? '#1e293b' : '#ffffff', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Điểm TB</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a' }}>
                    {rankings.length > 0 ? (rankings.reduce((s, r) => s + (r.total_score_S || 0), 0) / rankings.length).toFixed(1) : '0.0'}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ background: isDark ? '#1e293b' : '#ffffff', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Tin Đang Mở</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: isDark ? '#38bdf8' : '#2563eb' }}>{jobs.length}</div>
                </div>
                <div style={{ background: isDark ? '#1e293b' : '#ffffff', padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #334155' : '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#64748b', fontWeight: 600 }}>Đã Nộp</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#22c55e' }}>{myApplications.length}</div>
                </div>
              </div>
            )}
          </div>

          {/* Thành phần hệ thống Web */}
          <div style={{ background: isDark ? '#0b1324' : '#f8fafc', border: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: isDark ? '#f1f5f9' : '#0f172a', marginBottom: '10px' }}>
              🧩 Thành Phần Hệ Thống Web
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: isDark ? '#cbd5e1' : '#334155' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Tin tuyển dụng đang mở</span>
                <b>{jobs.length} vị trí</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Từ điển kỹ năng chuẩn</span>
                <b>{taxonomy ? Object.values(taxonomy.categories || {}).reduce((acc: number, arr: any) => acc + (Array.isArray(arr) ? arr.length : 0), 0) : 75} kỹ năng</b>
              </div>
              {!isCandidate && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Tài khoản hệ thống</span>
                  <b>{usersList.length > 0 ? `${usersList.length} tài khoản` : '3 vai trò'}</b>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Tỷ lệ đạt chuẩn (≥ 50đ)</span>
                <b style={{ color: '#16a34a' }}>
                  {rankings.length > 0 ? `${Math.round((rankings.filter((r) => (r.total_score_S || 0) >= 50).length / rankings.length) * 100)}%` : '0%'}
                </b>
              </div>
            </div>
          </div>

          {/* Hoạt động gần đây */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: isDark ? '#f1f5f9' : '#0f172a', marginBottom: '8px' }}>
              🔔 Hoạt Động Gần Đây
            </div>
            {notifications.length === 0 ? (
              <div style={{ fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>Chưa có hoạt động mới.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {notifications.slice(0, 4).map((n) => (
                  <div
                    key={n.id}
                    onClick={() => { markNotificationRead(n.id); setSelectedNotif(n); }}
                    style={{
                      padding: '10px', borderRadius: '8px', border: isDark ? '1px solid #1e293b' : '1px solid #e2e8f0', cursor: 'pointer',
                      background: n.is_read ? (isDark ? '#0b1324' : '#f8fafc') : (isDark ? 'rgba(22, 163, 74, 0.14)' : '#f0fdf4')
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 700, color: isDark ? '#f1f5f9' : '#1e293b' }}>{n.title}</div>
                    <div style={{ fontSize: '10px', color: isDark ? '#94a3b8' : '#475569', marginTop: '2px', lineHeight: 1.35 }}>
                      {String(n.content || '').slice(0, 68)}{String(n.content || '').length > 68 ? '...' : ''}
                    </div>
                    <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '3px' }}>{formatVNDateTime(n.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* =========================================================================
          COMBINED SIDE-BY-SIDE PANELS: XAI + CV (panelOrder controls layout)
         ========================================================================= */}
      {panelOrder.length > 0 && (selectedCandidate || viewingCvCandidate) && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
            padding: '32px 16px', overflowY: 'auto', zIndex: 1000,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) { closeXaiPanel(); closeCvPanel(); } }}
        >
          <div style={{
            display: 'flex', flexDirection: 'row', flexWrap: 'wrap',
            gap: '20px', justifyContent: 'center',
            maxWidth: panelOrder.length > 1 ? '1500px' : '780px',
            width: '100%',
          }}>
            {panelOrder.map((panelType) => {
              /* ===== XAI PANEL ===== */
              if (panelType === 'xai' && selectedCandidate) {
                const c = selectedCandidate;
                const fullJson = c.full_result_json || {};
                const evidenceReport = c.evidence_report || fullJson.evidence_report || {};
                const reqSkillsMap = evidenceReport.required_skills || evidenceReport.s1_matches || {};
                const prefSkillsMap = evidenceReport.preferred_skills || {};
                const citationsList = evidenceReport.semantic_citations || (evidenceReport.s3_best_chunk ? [{
                  jd_requirement: 'Yêu cầu năng lực dự án thực tế',
                  best_cv_chunk: evidenceReport.s3_best_chunk.chunk_text,
                  similarity: evidenceReport.s3_best_chunk.raw_cosine_sim,
                  is_valid_evidence: evidenceReport.s3_best_chunk.raw_cosine_sim >= 0.40,
                  status_label: evidenceReport.s3_best_chunk.raw_cosine_sim >= 0.40 ? '✓ BẰNG CHỨNG HỢP LỆ' : '⚠️ KHÔNG CÓ BẰNG CHỨNG PHÙ HỢP'
                }] : []);
                const detailedWarningsList = c.detailed_warnings || fullJson.detailed_warnings || [];
                const warningsList = c.warnings || fullJson.warnings || [];
                const s1Val = c.scores?.s1_required_skills ?? c.score_s1 ?? fullJson.scores?.s1_required_skills ?? 0;
                const s2Val = c.scores?.s2_preferred_skills ?? c.score_s2 ?? fullJson.scores?.s2_preferred_skills ?? 0;
                const s3Val = c.scores?.s3_semantic_match ?? c.score_s3 ?? fullJson.scores?.s3_semantic_match ?? 0;
                const totalVal = c.total_score_S ?? c.total_score_s ?? fullJson.total_score_S ?? 0;

                return (
                  <div key="xai" style={{
                    flex: '1 1 580px', minWidth: '340px', maxHeight: '88vh', overflowY: 'auto',
                    background: '#ffffff', borderRadius: '14px', boxShadow: '0 20px 60px rgba(0,0,0,0.18)',
                    padding: '24px', border: '1px solid #e2e8f0',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '16px' }}>
                      <div>
                        <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>
                          Giải Trình Bằng Chứng AI (XAI) — {c.candidate_code}
                        </h3>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>Tệp CV: {c.original_filename}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        {!panelOrder.includes('cv') && (
                          <button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: '11px' }}
                            onClick={() => openCvPanel(c)}>📄 Mở CV Kế Bên</button>
                        )}
                        <button className="btn btn-secondary" style={{ padding: '4px 10px' }} onClick={closeXaiPanel}>✕</button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                      {/* Score cards */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', textAlign: 'center' }}>
                        <div style={{ background: '#eff6ff', padding: '12px 8px', borderRadius: '8px', border: '1px solid #bfdbfe' }}>
                          <span style={{ fontSize: '11px', color: '#1e40af', fontWeight: 600 }}>Kỹ Năng Cốt Lõi</span>
                          <div style={{ fontSize: '18px', fontWeight: 800, color: '#1d4ed8', marginTop: '2px' }}>
                            {(s1Val * 100).toFixed(0)}%
                          </div>
                          <span style={{ fontSize: '10px', color: '#64748b' }}>Trọng số 50%</span>
                        </div>
                        <div style={{ background: '#fefce8', padding: '12px 8px', borderRadius: '8px', border: '1px solid #fef08a' }}>
                          <span style={{ fontSize: '11px', color: '#854d0e', fontWeight: 600 }}>Kỹ Năng Ưu Tiên</span>
                          <div style={{ fontSize: '18px', fontWeight: 800, color: '#ca8a04', marginTop: '2px' }}>
                            {(s2Val * 100).toFixed(0)}%
                          </div>
                          <span style={{ fontSize: '10px', color: '#64748b' }}>Điểm cộng 20%</span>
                        </div>
                        <div style={{ background: '#f0fdf4', padding: '12px 8px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                          <span style={{ fontSize: '11px', color: '#166534', fontWeight: 600 }}>Độ Khớp Dự Án</span>
                          <div style={{ fontSize: '18px', fontWeight: 800, color: '#16a34a', marginTop: '2px' }}>
                            {(s3Val * 100).toFixed(0)}%
                          </div>
                          <span style={{ fontSize: '10px', color: '#64748b' }}>Ngữ nghĩa 30%</span>
                        </div>
                        <div style={{ background: '#f8fafc', padding: '12px 8px', borderRadius: '8px', border: '2px solid #2563eb' }}>
                          <span style={{ fontSize: '11px', color: '#1e3a8a', fontWeight: 700 }}>Tổng Điểm Phù Hợp</span>
                          <div style={{ fontSize: '20px', fontWeight: 900, color: '#1e40af', marginTop: '2px' }}>
                            {totalVal}
                          </div>
                          <span style={{ fontSize: '10px', color: '#64748b' }}>Thang điểm 100</span>
                        </div>
                      </div>

                      {/* Thanh Nhật Ký Thời Gian & Luật Đánh Giá AI / ML */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px 14px' }}>
                        <div style={{ fontSize: '12px', color: '#475569' }}>
                          <div><strong>🕒 Thời gian chấm điểm:</strong> {formatVNDateTime(c.evaluated_at)}</div>
                          {fullJson.ml_calibration && (
                            <div style={{ color: '#4f46e5', fontWeight: 600 }}>
                              🤖 Xác suất ML: {fullJson.ml_calibration.ml_probability_pct}% (α = {fullJson.ml_calibration.ml_alpha}) • Điểm Rule: {fullJson.ml_calibration.rule_score_S}
                            </div>
                          )}
                        </div>
                        <span style={{
                          fontSize: '11px', fontWeight: 700, padding: '5px 10px', borderRadius: '6px',
                          background: fullJson.ml_calibration?.rule_guard?.startsWith('HARD_RULE') ? '#fef2f2' : '#eef2ff',
                          color: fullJson.ml_calibration?.rule_guard?.startsWith('HARD_RULE') ? '#b91c1c' : '#3730a3',
                          border: `1px solid ${fullJson.ml_calibration?.rule_guard?.startsWith('HARD_RULE') ? '#fecaca' : '#c7d2fe'}`
                        }}>
                          {fullJson.ml_calibration?.rule_guard === 'HARD_RULE_OUT_OF_DOMAIN'
                            ? '⛔ Luật Cứng: Khóa điểm Trái Ngành'
                            : fullJson.ml_calibration?.rule_guard === 'HARD_RULE_STUFFING'
                            ? '⛔ Luật Cứng: Khóa điểm Nhồi Từ Khóa'
                            : fullJson.ml_calibration?.rule_guard === 'SOFT_RULE_ML_ACTIVE'
                            ? '🛡️ Luật Mềm: ML Tự Học Đang Hoạt Động'
                            : '🛡️ Luật Chuẩn: Tự Học Khi HR Duyệt/Loại'}
                        </span>
                      </div>

                      {/* Skills grid */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                        {/* Required Skills */}
                        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', background: '#ffffff' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                            <h4 style={{ fontSize: '13px', fontWeight: 800, margin: 0, color: '#1e3a8a' }}>📌 Kỹ Năng Bắt Buộc:</h4>
                            <span style={{ fontSize: '11px', color: '#64748b' }}>{Object.keys(reqSkillsMap).length} kỹ năng</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {Object.keys(reqSkillsMap).length === 0 ? (
                              <span style={{ fontSize: '12px', color: '#94a3b8', fontStyle: 'italic' }}>Chưa có dữ liệu bóc tách.</span>
                            ) : (
                              Object.entries(reqSkillsMap).map(([skId, info]: any) => {
                                const isTier2 = info.m_k === 1.0 || (typeof info.evidence_level === 'string' && info.evidence_level.includes('Mức 2'));
                                const isTier1 = info.m_k === 0.5 || (typeof info.evidence_level === 'string' && info.evidence_level.includes('Mức 1'));
                                const isNegated = info.context_analysis?.context_type === 'NEGATED' || (typeof info.evidence_level === 'string' && info.evidence_level.includes('Phủ định'));
                                const badgeCls = isTier2 ? 'badge-green' : isTier1 ? 'badge-yellow' : 'badge-red';
                                const badgeText = isTier2 ? 'Mức 2 (Dự án thực tế)' : isTier1 ? 'Mức 1 (Chỉ liệt kê)' : isNegated ? 'Mức 0 (Phủ định)' : 'Mức 0 (Không tìm thấy)';
                                const locationText = info.location || (isTier2 ? 'Mục Dự Án / Kinh Nghiệm' : isTier1 ? 'Mục Kỹ Năng' : 'Không có trong CV');
                                const quote = info.evidence_quote;
                                const kwToHighlight = quote || info.matched_keyword || info.name || skId;

                                return (
                                  <div
                                    key={skId}
                                    onClick={() => handleHighlightInCv(kwToHighlight, isTier2 ? 'evidence' : isNegated ? 'error' : 'warning')}
                                    style={{
                                      padding: '10px 12px',
                                      background: activeHighlightText?.toLowerCase() === kwToHighlight.toLowerCase() ? (isTier2 ? '#f0fdf4' : '#fffbeb') : '#f8fafc',
                                      borderRadius: '8px',
                                      border: activeHighlightText?.toLowerCase() === kwToHighlight.toLowerCase() ? (isTier2 ? '1px solid #16a34a' : '1px solid #ca8a04') : '1px solid #e2e8f0',
                                      fontSize: '12px',
                                      cursor: 'pointer',
                                      transition: 'all 0.2s',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '4px'
                                    }}
                                    title="Nhấp để tô màu & định vị kỹ năng này trong CV"
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '13px' }}>
                                        {info.name || skId}
                                        <span style={{ marginLeft: '8px', fontSize: '11px', color: '#2563eb', fontWeight: 600, textDecoration: 'underline' }}>
                                          🔍 Định vị trong CV
                                        </span>
                                      </span>
                                      <span className={`badge ${badgeCls}`} style={{ fontSize: '10px' }}>{badgeText}</span>
                                    </div>

                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b' }}>
                                      <span>📍 Vị trí: <strong>{locationText}</strong></span>
                                      <span>Điểm: <strong>{info.score_pct ?? Math.round((info.m_k || 0) * 100)}%</strong></span>
                                    </div>

                                    {quote ? (
                                      <div style={{
                                        marginTop: '4px',
                                        padding: '6px 8px',
                                        background: isTier2 ? '#f0fdf4' : '#fefce8',
                                        borderLeft: isTier2 ? '3px solid #16a34a' : '3px solid #ca8a04',
                                        borderRadius: '4px',
                                        fontSize: '11px',
                                        color: isTier2 ? '#166534' : '#854d0e',
                                        fontStyle: 'italic',
                                        lineHeight: 1.4
                                      }}>
                                        « {quote} »
                                        {info.context_analysis && (
                                          <div style={{ marginTop: '4px', fontStyle: 'normal', fontSize: '10.5px', color: '#334155', borderTop: '1px dashed #cbd5e1', paddingTop: '3px' }}>
                                            🧠 <b>Ngữ cảnh ({info.context_analysis.label}):</b> {info.context_analysis.reason}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <div style={{ marginTop: '2px', fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>
                                        ✕ Không tìm thấy câu văn chứa từ khóa trong hồ sơ.
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>

                        {/* Preferred Skills */}
                        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', background: '#ffffff' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                            <h4 style={{ fontSize: '13px', fontWeight: 800, margin: 0, color: '#854d0e' }}>⭐ Kỹ Năng Ưu Tiên (Cộng Điểm):</h4>
                            <span style={{ fontSize: '11px', color: '#64748b' }}>{Object.keys(prefSkillsMap).length} kỹ năng</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {Object.keys(prefSkillsMap).length === 0 ? (
                              <span style={{ fontSize: '12px', color: '#94a3b8', fontStyle: 'italic' }}>
                                Vị trí này không yêu cầu kỹ năng phụ (Áp dụng Active Set).
                              </span>
                            ) : (
                              Object.entries(prefSkillsMap).map(([skId, info]: any) => {
                                const isTier2 = info.m_k === 1.0 || (typeof info.evidence_level === 'string' && info.evidence_level.includes('Mức 2'));
                                const isTier1 = info.m_k === 0.5 || (typeof info.evidence_level === 'string' && info.evidence_level.includes('Mức 1'));
                                const isNegated = info.context_analysis?.context_type === 'NEGATED' || (typeof info.evidence_level === 'string' && info.evidence_level.includes('Phủ định'));
                                const badgeCls = isTier2 ? 'badge-green' : isTier1 ? 'badge-yellow' : 'badge-red';
                                const badgeText = isTier2 ? 'Mức 2 (Thực chiến)' : isTier1 ? 'Mức 1 (Biết)' : isNegated ? 'Mức 0 (Phủ định)' : 'Mức 0 (Thiếu)';
                                const locationText = info.location || (isTier2 ? 'Mục Dự Án' : isTier1 ? 'Mục Kỹ Năng' : 'Không có trong CV');
                                const quote = info.evidence_quote;
                                const kwToHighlight = quote || info.matched_keyword || info.name || skId;

                                return (
                                  <div
                                    key={skId}
                                    onClick={() => handleHighlightInCv(kwToHighlight, isTier2 ? 'evidence' : isNegated ? 'error' : 'warning')}
                                    style={{
                                      padding: '10px 12px',
                                      background: activeHighlightText?.toLowerCase() === kwToHighlight.toLowerCase() ? '#fefce8' : '#f8fafc',
                                      borderRadius: '8px',
                                      border: activeHighlightText?.toLowerCase() === kwToHighlight.toLowerCase() ? '1px solid #ca8a04' : '1px solid #e2e8f0',
                                      fontSize: '12px',
                                      cursor: 'pointer',
                                      transition: 'all 0.2s',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '4px'
                                    }}
                                    title="Nhấp để tô màu & định vị kỹ năng này trong CV"
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '13px' }}>
                                        {info.name || skId}
                                        <span style={{ marginLeft: '8px', fontSize: '11px', color: '#ca8a04', fontWeight: 600, textDecoration: 'underline' }}>
                                          🔍 Định vị
                                        </span>
                                      </span>
                                      <span className={`badge ${badgeCls}`} style={{ fontSize: '10px' }}>{badgeText}</span>
                                    </div>

                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b' }}>
                                      <span>📍 Vị trí: <strong>{locationText}</strong></span>
                                      <span>Điểm: <strong>{info.score_pct ?? Math.round((info.m_k || 0) * 100)}%</strong></span>
                                    </div>

                                    {quote ? (
                                      <div style={{
                                        marginTop: '4px',
                                        padding: '6px 8px',
                                        background: isTier2 ? '#f0fdf4' : '#fefce8',
                                        borderLeft: isTier2 ? '3px solid #16a34a' : '3px solid #ca8a04',
                                        borderRadius: '4px',
                                        fontSize: '11px',
                                        color: isTier2 ? '#166534' : '#854d0e',
                                        fontStyle: 'italic',
                                        lineHeight: 1.4
                                      }}>
                                        « {quote} »
                                        {info.context_analysis && (
                                          <div style={{ marginTop: '4px', fontStyle: 'normal', fontSize: '10.5px', color: '#334155', borderTop: '1px dashed #cbd5e1', paddingTop: '3px' }}>
                                            🧠 <b>Ngữ cảnh ({info.context_analysis.label}):</b> {info.context_analysis.reason}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <div style={{ marginTop: '2px', fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>
                                        ✕ Không tìm thấy câu văn chứa từ khóa trong hồ sơ.
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Semantic citations */}
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <h4 style={{ fontSize: '13px', fontWeight: 800, margin: 0, color: '#166534' }}>
                            🔍 Trích Dẫn & Bằng Chứng Ngữ Nghĩa Dự Án (Semantic Matching):
                          </h4>
                          <span style={{ fontSize: '11px', color: '#64748b' }}>
                            {citationsList.filter((c: any) => c.is_valid_evidence === true || (c.similarity && c.similarity >= 0.40)).length} / {citationsList.length} yêu cầu có bằng chứng hợp lệ
                          </span>
                        </div>

                        {citationsList.length === 0 ? (
                          <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '12px', color: '#94a3b8', fontStyle: 'italic' }}>
                            Không tìm thấy đoạn mô tả dự án tương đồng để trích dẫn.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {citationsList.map((cite: any, cIdx: number) => {
                              const snippet = cite.best_cv_chunk || cite.chunk_text || '';
                              const isValid = cite.is_valid_evidence === true || (cite.similarity && cite.similarity >= 0.40);
                              const simPct = cite.similarity ? (cite.similarity * 100).toFixed(1) + '%' : '0%';

                              if (isValid) {
                                return (
                                  <div
                                    key={cIdx}
                                    onClick={() => handleHighlightInCv(snippet, 'evidence')}
                                    style={{
                                      padding: '12px', background: '#f0fdf4', borderRadius: '8px',
                                      border: activeHighlightText === snippet ? '2px solid #16a34a' : '1px solid #86efac',
                                      fontSize: '12px', cursor: 'pointer', transition: 'all 0.2s'
                                    }}
                                    title="Nhấp để tô màu & cuộn đến câu trích dẫn dự án trong CV"
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                      <span style={{ color: '#166534', fontWeight: 700 }}>
                                        🎯 Yêu cầu: "{cite.jd_requirement}"
                                      </span>
                                      <span className="badge badge-green" style={{ fontSize: '10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        ✓ BẰNG CHỨNG HỢP LỆ ({simPct})
                                      </span>
                                    </div>
                                    <p style={{ margin: 0, fontStyle: 'italic', color: '#14532d', lineHeight: 1.5, background: '#ffffff', padding: '8px 10px', borderRadius: '6px', border: '1px solid #bbf7d0' }}>
                                      « {snippet || 'Chưa có trích đoạn'} »
                                    </p>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', fontSize: '11px', color: '#15803d' }}>
                                      <span>{cite.explanation || 'Trích đoạn dự án đạt độ tin cậy chứng minh năng lực thực tế.'}</span>
                                      <span style={{ textDecoration: 'underline', fontWeight: 600 }}>[🔍 Định vị trong CV]</span>
                                    </div>
                                  </div>
                                );
                              } else {
                                return (
                                  <div
                                    key={cIdx}
                                    onClick={() => snippet && handleHighlightInCv(snippet, 'warning')}
                                    style={{
                                      padding: '12px', background: '#fffbeb', borderRadius: '8px',
                                      border: activeHighlightText === snippet ? '2px solid #f59e0b' : '1px solid #fde68a',
                                      fontSize: '12px', cursor: snippet ? 'pointer' : 'default', transition: 'all 0.2s'
                                    }}
                                    title={snippet ? "Nhấp để xem đoạn có độ khớp cao nhất trong CV" : ""}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                      <span style={{ color: '#92400e', fontWeight: 700 }}>
                                        🎯 Yêu cầu: "{cite.jd_requirement}"
                                      </span>
                                      <span className="badge badge-yellow" style={{ fontSize: '10px', background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>
                                        ⚠️ KHÔNG CÓ BẰNG CHỨNG PHÙ HỢP ({simPct})
                                      </span>
                                    </div>
                                    <div style={{ color: '#b45309', fontSize: '12px', marginBottom: snippet ? '6px' : '0' }}>
                                      {cite.explanation || `Không có đoạn mô tả dự án nào chứng minh năng lực này (độ tương đồng chỉ đạt ${simPct}, dưới ngưỡng bằng chứng 40%).`}
                                    </div>
                                    {snippet && (
                                      <div style={{ background: '#ffffff', padding: '6px 10px', borderRadius: '6px', border: '1px dashed #fcd34d', fontSize: '11px', color: '#78350f', fontStyle: 'italic', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <span>Đoạn gần nhất trong CV: « {snippet} »</span>
                                        <span style={{ color: '#2563eb', textDecoration: 'underline', fontWeight: 600, flexShrink: 0, marginLeft: '8px' }}>[🔍 Xem đoạn này]</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              }
                            })}
                          </div>
                        )}
                      </div>

                      {/* Warnings Section: Structured Audit Warnings */}
                      {((detailedWarningsList && detailedWarningsList.length > 0) || warningsList.length > 0) && (
                        <div>
                          <h4 style={{ fontSize: '13px', fontWeight: 800, margin: '0 0 10px', color: '#b91c1c' }}>
                            ⚠️ Bảng Báo Cáo Kiểm Toán & Cảnh Báo Hệ Thống:
                          </h4>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {detailedWarningsList && detailedWarningsList.length > 0 ? (
                              detailedWarningsList.map((w: any, idx: number) => {
                                const isHigh = w.severity === 'HIGH';
                                const isInfo = w.severity === 'INFO';
                                const bg = isHigh ? '#fef2f2' : isInfo ? '#f0fdf4' : '#fffbeb';
                                const border = isHigh ? '#fca5a5' : isInfo ? '#86efac' : '#fde68a';
                                const titleColor = isHigh ? '#991b1b' : isInfo ? '#166534' : '#92400e';
                                const kw = w.category === 'MISSING_MANDATORY' ? '' : w.target_keyword;

                                return (
                                  <div
                                    key={idx}
                                    onClick={() => kw && handleHighlightInCv(kw, isHigh ? 'error' : 'warning')}
                                    style={{
                                      padding: '12px 14px', background: bg, borderRadius: '8px', border: `1px solid ${border}`,
                                      cursor: kw ? 'pointer' : 'default', transition: 'all 0.2s',
                                      boxShadow: activeHighlightText === kw ? '0 0 0 2px #dc2626' : 'none'
                                    }}
                                    title={kw ? `Nhấp để định vị từ khóa '${kw}' trong CV` : ''}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                      <span style={{ fontWeight: 800, color: titleColor, fontSize: '13px' }}>
                                        {w.icon} {w.title}
                                      </span>
                                      {kw && (
                                        <span style={{ fontSize: '11px', color: '#2563eb', textDecoration: 'underline', fontWeight: 600 }}>
                                          🔍 Định vị '{kw}' trong CV
                                        </span>
                                      )}
                                    </div>
                                    <p style={{ margin: '0 0 6px', fontSize: '12px', color: isHigh ? '#7f1d1d' : isInfo ? '#14532d' : '#78350f', lineHeight: 1.45 }}>
                                      {w.description}
                                    </p>
                                    {w.recommendation && (
                                      <div style={{ fontSize: '11px', color: '#475569', background: '#ffffff', padding: '6px 10px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                                        <strong>💡 Khuyến nghị HR:</strong> {w.recommendation}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            ) : (
                              warningsList.map((w: string, idx: number) => {
                                let kw = w;
                                const match = w.match(/'([^']+)'/);
                                if (match) kw = match[1];
                                return (
                                  <div
                                    key={idx}
                                    onClick={() => handleHighlightInCv(kw, 'error')}
                                    style={{
                                      padding: '10px 12px', background: '#fef2f2', borderRadius: '6px', border: '1px solid #fecaca',
                                      cursor: 'pointer', fontSize: '12px', color: '#991b1b'
                                    }}
                                    title="Nhấp để tô màu & nhảy đến đoạn nghi vấn trong CV"
                                  >
                                    • {w} <span style={{ fontSize: '11px', color: '#2563eb', textDecoration: 'underline', fontWeight: 700 }}>[🔍 Định vị trong CV]</span>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              /* ===== CV PANEL ===== */
              if (panelType === 'cv' && viewingCvCandidate) {
                return (
                  <div key="cv" style={{
                    flex: '1 1 580px', minWidth: '340px', maxHeight: '88vh',
                    background: '#ffffff', borderRadius: '14px', boxShadow: '0 20px 60px rgba(0,0,0,0.18)',
                    padding: '24px', border: '1px solid #e2e8f0',
                    display: 'flex', flexDirection: 'column',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '16px' }}>
                      <div>
                        <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#1e3a8a' }}>
                          📄 Xem Lại Nội Dung CV — {viewingCvCandidate.candidate_code}
                        </h3>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>
                          Tệp gốc: {viewingCvCandidate.original_filename} • Đã ẩn danh thông tin cá nhân (PII Masked)
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        {!panelOrder.includes('xai') && (
                          <button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: '11px' }}
                            onClick={() => openXaiPanel(viewingCvCandidate)}>🔍 Mở Bằng Chứng Kế Bên</button>
                        )}
                        <button className="btn btn-secondary" style={{ padding: '4px 10px' }} onClick={closeCvPanel}>✕</button>
                      </div>
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto', background: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                      {activeHighlightText && (
                        <div style={{
                          padding: '8px 12px', marginBottom: '12px', borderRadius: '6px',
                          background: highlightTone === 'error' ? '#fef2f2' : highlightTone === 'warning' ? '#fefce8' : '#f0fdf4',
                          border: `1px solid ${highlightTone === 'error' ? '#fecaca' : highlightTone === 'warning' ? '#fef08a' : '#bbf7d0'}`,
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                        }}>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: highlightTone === 'error' ? '#991b1b' : highlightTone === 'warning' ? '#854d0e' : '#166534' }}>
                            🎯 Đang đối soát & tô màu: <b>"{activeHighlightText}"</b>
                          </span>
                          <button
                            className="btn btn-secondary"
                            style={{ padding: '2px 8px', fontSize: '10px' }}
                            onClick={() => setActiveHighlightText(null)}
                          >
                            ✕ Bỏ tô màu
                          </button>
                        </div>
                      )}

                      {viewingCvCandidate.raw_text ? (
                        renderHighlightedCv(viewingCvCandidate.raw_text, activeHighlightText, highlightTone)
                      ) : (
                        <div style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                          <p>Văn bản hồ sơ đã được xử lý và phân đoạn an toàn trong hệ thống.</p>
                          <p style={{ fontSize: '12px' }}>Bạn có thể bấm nút <b>"Đánh Giá AI"</b> để xem trích dẫn bằng chứng và phân tích chi tiết từng kỹ năng.</p>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
                      <button className="btn btn-secondary" onClick={closeCvPanel}>
                        Đóng
                      </button>
                    </div>
                  </div>
                );
              }

              return null;
            })}
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL SOẠN & GỬI EMAIL TUYỂN DỤNG (MỜI PHỎNG VẤN / TỪ CHỐI LỊCH SỰ)
         ========================================================================= */}
      {emailCandidate && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: '640px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#1e3a8a' }}>
                  ✉️ Soạn & Gửi Thư Tuyển Dụng — {emailCandidate.candidate_code}
                </h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  Điểm phù hợp: <b>{emailCandidate.total_score_S}/100</b> • Tệp: {emailCandidate.original_filename}
                </span>
              </div>
              <button className="btn btn-secondary" style={{ padding: '4px 10px' }} onClick={() => setEmailCandidate(null)}>✕</button>
            </div>

            {/* Chọn mẫu thư */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
              <button
                type="button"
                className={`btn ${emailType === 'invite' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1, padding: '8px 12px', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                onClick={() => {
                  setEmailType('invite');
                  updateEmailTemplate(emailCandidate, 'invite');
                }}
              >
                🎉 Thư Mời Phỏng Vấn (Đạt chuẩn)
              </button>
              <button
                type="button"
                className={`btn ${emailType === 'reject' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1, padding: '8px 12px', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                onClick={() => {
                  setEmailType('reject');
                  updateEmailTemplate(emailCandidate, 'reject');
                }}
              >
                🤝 Thư Từ Chối Lịch Sự (Chưa phù hợp)
              </button>
            </div>

            {emailType === 'invite' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px', background: '#f8fafc', padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
                    📅 Lịch phỏng vấn:
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    style={{ width: '100%', padding: '7px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                    value={interviewTime}
                    onChange={(e) => setInterviewTime(e.target.value)}
                    placeholder="VD: 09:30 AM, Thứ Hai 01/12/2026"
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
                    📍 Địa điểm phỏng vấn:
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    style={{ width: '100%', padding: '7px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                    value={interviewLocation}
                    onChange={(e) => setInterviewLocation(e.target.value)}
                    placeholder="VD: Google Meet / Văn Phòng Tầng 5"
                  />
                </div>
              </div>
            )}

            <p style={{ fontSize: '12px', color: '#64748b', marginBottom: '8px' }}>
              Nội dung thư đã được cá nhân hóa tự động theo điểm số và vị trí tuyển dụng. Bạn có thể chỉnh sửa trực tiếp nội dung dưới đây:
            </p>

            <textarea
              className="form-control"
              rows={12}
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', lineHeight: 1.55, fontFamily: 'inherit' }}
              value={customEmailText}
              onChange={(e) => setCustomEmailText(e.target.value)}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                onClick={() => {
                  navigator.clipboard.writeText(customEmailText);
                  alert('Đã sao chép nội dung thư vào Clipboard!');
                }}
              >
                <Copy size={14} /> Sao Chép Thư
              </button>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEmailCandidate(null)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ background: emailType === 'invite' ? '#16a34a' : '#dc2626', display: 'flex', alignItems: 'center', gap: '6px' }}
                  onClick={handleSendEmail}
                >
                  <Mail size={14} /> Xác Nhận Gửi & Cập Nhật Trạng Thái
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    
      
      {/* =========================================================================
          MODAL XEM CHI TIẾT THÔNG BÁO THẬT (NOTIFICATION DETAIL MODAL)
         ========================================================================= */}
      {selectedNotif && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 100000, padding: '20px'
        }}>
          <div style={{
            background: '#ffffff', borderRadius: '16px', maxWidth: '540px', width: '100%',
            boxShadow: '0 25px 60px rgba(0,0,0,0.3)', border: '1px solid #e2e8f0',
            overflow: 'hidden', animation: 'fadeIn 0.2s ease-out'
          }}>
            {/* Modal Header */}
            <div style={{
              background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
              padding: '18px 22px', color: '#ffffff',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Bell size={20} color="#ffffff" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Chi Tiết Thông Báo</h3>
                  <span style={{ fontSize: '11px', color: '#bfdbfe' }}>
                    {selectedNotif.created_at ? new Date(selectedNotif.created_at).toLocaleString('vi-VN') : 'Vừa xong'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotif(null)}
                style={{ background: 'none', border: 'none', color: '#ffffff', fontSize: '20px', cursor: 'pointer', padding: '4px' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '22px' }}>
              <div style={{ marginBottom: '14px' }}>
                <span className={`badge ${selectedNotif.n_type === 'APPLICATION' ? 'badge-green' : selectedNotif.n_type === 'INTERVIEW' ? 'badge-blue' : 'badge-yellow'}`} style={{ fontSize: '11px', marginBottom: '8px', display: 'inline-block' }}>
                  {selectedNotif.n_type === 'APPLICATION' ? '📄 HỒ SƠ ỨNG TUYỂN' : selectedNotif.n_type === 'INTERVIEW' ? '📅 LỊCH PHỎNG VẤN' : '🔔 THÔNG BÁO HỆ THỐNG'}
                </span>
                <h4 style={{ margin: '4px 0 0', fontSize: '17px', fontWeight: 800, color: '#0f172a', lineHeight: 1.4 }}>
                  {selectedNotif.title}
                </h4>
              </div>

              <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '14px', lineHeight: 1.6, color: '#334155' }}>
                {selectedNotif.content}
              </div>

              {/* Action Buttons */}
              <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
                {(currentUser.role === 'hr' || currentUser.role === 'admin') && (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '9px 14px', fontSize: '13px' }}
                      onClick={() => {
                        setSelectedNotif(null);
                        setActiveTab('stepper');
                        setCurrentStep(3);
                      }}
                    >
                      🏆 Đi Đến Bảng Xếp Hạng
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '9px 16px', fontSize: '13px' }}
                      onClick={() => {
                        setSelectedNotif(null);
                        setActiveTab('stepper');
                        setCurrentStep(2);
                      }}
                    >
                      📂 Mở Hộp Thư Chờ Duyệt (Inbox)
                    </button>
                  </>
                )}

                {currentUser.role === 'candidate' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '9px 16px', fontSize: '13px' }}
                    onClick={() => {
                      setSelectedNotif(null);
                      setActiveTab('candidate_mailbox');
                      if (currentUser.id) fetchCandidateLetters(currentUser.id);
                    }}
                  >
                    ✉️ Xem Hộp Thư Tuyển Dụng
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '9px 14px', fontSize: '13px' }}
                  onClick={() => setSelectedNotif(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL XEM CHI TIẾT THƯ TUYỂN DỤNG & LỊCH HẸN (LETTER DETAIL MODAL)
         ========================================================================= */}
      {selectedLetter && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 100000, padding: '20px'
        }}>
          <div style={{
            background: '#ffffff', borderRadius: '16px', maxWidth: '620px', width: '100%',
            boxShadow: '0 25px 60px rgba(0,0,0,0.3)', border: '1px solid #e2e8f0',
            overflow: 'hidden', animation: 'fadeIn 0.2s ease-out'
          }}>
            {/* Header Letter */}
            <div style={{
              background: selectedLetter.letter_type === 'invite' ? 'linear-gradient(135deg, #15803d 0%, #16a34a 100%)' : 'linear-gradient(135deg, #334155 0%, #475569 100%)',
              padding: '20px 24px', color: '#ffffff',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div>
                <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#dcfce7' }}>
                  Smart ATS Enterprise • Bộ Phận Tuyển Dụng Nhân Sự
                </span>
                <h3 style={{ margin: '4px 0 0', fontSize: '18px', fontWeight: 800 }}>
                  {selectedLetter.letter_type === 'invite' ? '🎉 THƯ MỜI PHỎNG VẤN CHÍNH THỨC' : '🤝 THÔNG BÁO KẾT QUẢ TUYỂN DỤNG'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLetter(null)}
                style={{ background: 'none', border: 'none', color: '#ffffff', fontSize: '22px', cursor: 'pointer', padding: '4px' }}
              >
                ✕
              </button>
            </div>

            {/* Letter Body */}
            <div style={{ padding: '24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '16px', fontSize: '13px' }}>
                <div><b>Vị trí ứng tuyển:</b> {selectedLetter.job_title}</div>
                <div><b>Mã ứng viên:</b> <code>{selectedLetter.candidate_code}</code></div>
                <div><b>Người gửi:</b> {selectedLetter.sender_name || 'Hội Đồng Tuyển Dụng'}</div>
                <div><b>Ngày gửi:</b> {new Date(selectedLetter.created_at).toLocaleDateString('vi-VN')}</div>
              </div>

              {selectedLetter.interview_time && (
                <div style={{
                  background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px',
                  padding: '14px 18px', marginBottom: '16px'
                }}>
                  <div style={{ fontWeight: 800, color: '#166534', fontSize: '14px', marginBottom: '6px' }}>
                    📅 THÔNG TIN LỊCH HẸN PHỎNG VẤN
                  </div>
                  <div style={{ fontSize: '13px', color: '#15803d', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div>⏰ <b>Thời gian:</b> {selectedLetter.interview_time}</div>
                    {selectedLetter.interview_location && <div>📍 <b>Địa điểm:</b> {selectedLetter.interview_location}</div>}
                  </div>
                </div>
              )}

              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontWeight: 700, fontSize: '13px', color: '#475569', marginBottom: '6px' }}>Nội dung thư:</div>
                <div style={{
                  background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px',
                  padding: '16px', fontSize: '13px', lineHeight: 1.65, color: '#1e293b',
                  whiteSpace: 'pre-wrap', maxHeight: '220px', overflowY: 'auto'
                }}>
                  {selectedLetter.content}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' }}>
                <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                  Smart ATS Recruitment Engine
                </span>
                <div style={{ display: 'flex', gap: '10px' }}>
                  {selectedLetter.letter_type === 'invite' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ background: '#16a34a', padding: '9px 18px', fontSize: '13px', fontWeight: 700 }}
                      onClick={async () => {
                        try {
                          await fetch(`${API_BASE}/api/candidates/letters/${selectedLetter.id}/confirm`, { method: 'PUT' });
                          if (currentUser?.id) fetchCandidateLetters(currentUser.id);
                        } catch {}
                        alert('✅ Bạn đã xác nhận tham gia phỏng vấn thành công! Hệ thống đã ghi nhận thời gian phản hồi.');
                        setSelectedLetter(null);
                      }}
                    >
                      ✓ Xác Nhận Tham Gia
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '9px 16px', fontSize: '13px' }}
                    onClick={() => setSelectedLetter(null)}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      
      {/* =========================================================================
          MODAL CÀI ĐẶT TÀI KHOẢN & HỒ SƠ CÁ NHÂN (PROFILE & PREFERENCES MODAL)
         ========================================================================= */}
      {showProfileModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 100000, padding: '20px'
        }}>
          <div style={{
            background: '#ffffff', borderRadius: '16px', maxWidth: '580px', width: '100%',
            boxShadow: '0 25px 60px rgba(0,0,0,0.3)', border: '1px solid #e2e8f0',
            overflow: 'hidden', animation: 'fadeIn 0.2s ease-out', maxHeight: '90vh', display: 'flex', flexDirection: 'column'
          }}>
            {/* Modal Header */}
            <div style={{
              background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
              padding: '18px 24px', color: '#ffffff',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>⚙️ Cài Đặt Tài Khoản & Hồ Sơ</h3>
                <span style={{ fontSize: '12px', color: '#bfdbfe' }}>
                  Cập nhật thông tin định danh, chuyên môn, sở thích và tùy chọn tài khoản
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                style={{ background: 'none', border: 'none', color: '#ffffff', fontSize: '20px', cursor: 'pointer', padding: '4px' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleUpdateProfile} style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Họ và tên
                  </label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    value={profileForm.full_name}
                    onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Email liên hệ
                </label>
                <input
                  type="email"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Công việc / Vị trí chuyên môn hiện tại
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Kỹ sư lập trình Backend Python / Node.js"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  value={profileForm.headline}
                  onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Kỹ năng yêu thích & Sở thích công nghệ
                </label>
                <textarea
                  rows={2}
                  placeholder="Ví dụ: FastAPI, Docker, Microservices, Redis, AI/NLP, PostgreSQL..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontFamily: 'inherit', boxSizing: 'border-box' }}
                  value={profileForm.interests}
                  onChange={(e) => setProfileForm({ ...profileForm, interests: e.target.value })}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Ghi chú & Giới thiệu bản thân
                </label>
                <textarea
                  rows={3}
                  placeholder="Mô tả mục tiêu nghề nghiệp, kinh nghiệm dự án tiêu biểu hoặc ghi chú bổ sung..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontFamily: 'inherit', boxSizing: 'border-box' }}
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Đổi mật khẩu mới (Để trống nếu không muốn thay đổi)
                </label>
                <input
                  type="password"
                  placeholder="••••••••"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  value={profileForm.new_password}
                  onChange={(e) => setProfileForm({ ...profileForm, new_password: e.target.value })}
                />
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '9px 16px', fontSize: '13px' }}
                  onClick={() => setShowProfileModal(false)}
                >
                  Hủy Bỏ
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmittingProfile}
                  style={{ padding: '9px 20px', fontSize: '13px', fontWeight: 700, background: '#2563eb' }}
                >
                  {isSubmittingProfile ? 'Đang lưu...' : '💾 Lưu Thay Đổi & Cập Nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          REALTIME TOAST NOTIFICATIONS (POPUP THÔNG BÁO TỨC THÌ 1 - N)
         ========================================================================= */}
      <div style={{
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        maxWidth: '380px',
        pointerEvents: 'none'
      }}>
        {toasts.map((t) => (
          <div
            key={t.id}
            style={{
              pointerEvents: 'auto',
              background: '#ffffff',
              borderRadius: '10px',
              padding: '14px 16px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.18)',
              border: t.type === 'success' ? '1px solid #86efac' : t.type === 'warning' ? '1px solid #fde68a' : '1px solid #93c5fd',
              borderLeft: t.type === 'success' ? '4px solid #16a34a' : t.type === 'warning' ? '4px solid #ca8a04' : '4px solid #2563eb',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 800, fontSize: '13px', color: '#0f172a' }}>{t.title}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '10px', color: '#94a3b8' }}>{t.timestamp}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '0 2px' }}
                >
                  ✕
                </button>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.45 }}>{t.message}</p>
          </div>
        ))}
      </div>
    </div>
  );
}


export default function App() {
  return (
    <ErrorBoundary>
      <SmartAtsMain />
    </ErrorBoundary>
  );
}

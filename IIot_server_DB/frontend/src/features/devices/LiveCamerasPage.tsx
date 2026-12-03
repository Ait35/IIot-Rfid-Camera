import React, { useState, useMemo } from 'react';
import {
  Video,
  Search,
  RefreshCw,
  Play,
  Square,
  LayoutGrid,
  Columns2,
  MapPin,
  Settings2,
} from 'lucide-react';
import type { JoinedIPCam } from '../../types';
import { checkDeviceStatus } from '../../services/utils';
import { CameraStreamPlayer } from './components/CameraStreamPlayer';

interface LiveCamerasPageProps {
  cameras: JoinedIPCam[];
  onRefresh: () => Promise<void> | void;
  onNavigate: (tab: string) => void;
}

export const LiveCamerasPage: React.FC<LiveCamerasPageProps> = ({
  cameras,
  onRefresh,
  onNavigate,
}) => {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [columns, setColumns] = useState<1 | 2>(2);
  const [playAllOnline, setPlayAllOnline] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  const groupOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of cameras) {
      if (c.group_id != null) {
        map.set(c.group_id, c.group_name || '');
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [cameras]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cameras.filter((c) => {
      if (groupFilter !== 'all' && String(c.group_id) !== groupFilter) return false;
      if (!q) return true;
      return (
        c.cam_name?.toLowerCase().includes(q) ||
        c.ip?.toLowerCase().includes(q) ||
        c.local?.toLowerCase().includes(q) ||
        c.brand?.toLowerCase().includes(q) ||
        String(c.ip_cam_id).includes(q)
      );
    });
  }, [cameras, search, groupFilter]);

  const onlineStreamableCount = filtered.filter((c) => c.status && c.rtsp_url).length;

  return (
    <div className="devices-page">
      <div className="page-header-row">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Video size={22} className="text-pink" />
            <span>ดูสตรีมกล้องสด (IP Camera Live)</span>
          </h2>
          <p className="page-sub">
            ถ่ายทอดสดจาก RTSP ผ่าน WebSocket MPEG1 พร้อมอัปเดตสถานะออนไลน์แบบเรียลไทม์ผ่าน SSE
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw size={15} className={isRefreshing ? 'spin' : ''} />
            <span>รีเฟรช</span>
          </button>

          {playAllOnline ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => setPlayAllOnline(false)}
            >
              <Square size={14} fill="currentColor" />
              <span>หยุดสตรีมทั้งหมด</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setPlayAllOnline(true)}
              disabled={onlineStreamableCount === 0}
              title="เปิดสตรีมเฉพาะกล้องที่ออนไลน์และมี RTSP URL"
            >
              <Play size={14} fill="currentColor" />
              <span>เปิดกล้องออนไลน์ ({onlineStreamableCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Layout Toolbar */}
      <div className="history-table-card" style={{ marginBottom: '18px' }}>
        <div className="table-toolbar">
          <div className="toolbar-search-box" style={{ flex: 1, minWidth: '240px' }}>
            <Search size={16} className="search-icon" />
            <input
              type="search"
              placeholder="ค้นหาชื่อกล้อง, IP, ยี่ห้อ หรือสถานที่..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="toolbar-filter-wrap">
            <select
              className="status-filter-select"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
            >
              <option value="all">ทุกกลุ่ม (Group)</option>
              {groupOptions.map(([id, name]) => (
                <option key={id} value={String(id)}>
                  Group #{id}
                  {name ? ` (${name})` : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`btn btn-sm ${columns === 2 ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setColumns(2)}
              title="แสดง 2 คอลัมน์"
            >
              <LayoutGrid size={14} />
              <span>2 ช่อง</span>
            </button>

            <button
              type="button"
              className={`btn btn-sm ${columns === 1 ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setColumns(1)}
              title="แสดงขนาดใหญ่ 1 คอลัมน์"
            >
              <Columns2 size={14} />
              <span>ขนาดใหญ่</span>
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="history-table-card table-empty-row">
          <Video size={38} className="text-muted" style={{ marginBottom: '8px' }} />
          <div>ไม่พบกล้อง IP Camera ในระบบ</div>
        </div>
      ) : (
        <div className={`camera-live-grid ${columns === 1 ? 'single-col' : ''}`}>
          {filtered.map((cam) => {
            const statusInfo = checkDeviceStatus({
              status: cam.status,
              last_active_at: cam.last_active_at ?? null,
            });
            const shouldAutoPlay = Boolean(playAllOnline && cam.status && cam.rtsp_url);

            return (
              <div key={cam.ip_cam_id} className="camera-live-card">
                <div className="camera-live-card-head">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Video size={16} className="text-pink" />
                      <h3 style={{ fontSize: '15px', fontWeight: 750 }}>{cam.cam_name}</h3>
                      <span className="badge badge-gray mono">#{cam.ip_cam_id}</span>
                    </div>
                    <div
                      className="text-muted"
                      style={{
                        fontSize: '12px',
                        marginTop: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="mono">{cam.ip}</span>
                      {cam.local && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          · <MapPin size={12} /> {cam.local}
                        </span>
                      )}
                      {cam.group_id != null && (
                        <span>
                          · Group #{cam.group_id}
                          {cam.group_name ? ` (${cam.group_name})` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className={`badge ${statusInfo.isOnline ? 'badge-active' : 'badge-stolen'}`}>
                      {statusInfo.statusLabel}
                    </span>
                    {!cam.rtsp_url && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onNavigate('device_manager')}
                        title="ไปตั้งค่า RTSP URL ในหน้า Manager"
                      >
                        <Settings2 size={13} />
                        <span>ตั้งค่า</span>
                      </button>
                    )}
                  </div>
                </div>

                <CameraStreamPlayer
                  camId={cam.ip_cam_id}
                  camName={cam.cam_name}
                  rtspUrl={cam.rtsp_url}
                  isOnline={statusInfo.isOnline}
                  autoPlay={shouldAutoPlay}
                  minHeight={columns === 1 ? 420 : 280}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { format } from 'date-fns'
import type { Department, ProjectContract } from '@/lib/types'
import ProjectFormModal, { formatMoney } from './ProjectFormModal'

const STATUS_LABELS: Record<string, string> = {
  planning: 'Planning', active: 'Active', on_hold: 'On Hold',
  completed: 'Completed', cancelled: 'Cancelled'
}
const STATUS_COLORS: Record<string, [string, string]> = {
  planning: ['#E6F1FB', '#185FA5'], active: ['#E1F5EE', '#0F6E56'],
  on_hold: ['#FAEEDA', '#854F0B'], completed: ['#EAF3DE', '#3B6D11'],
  cancelled: ['#FCEBEB', '#A32D2D']
}
const PRIORITY_COLORS: Record<string, string> = {
  low: '#0F6E56', medium: '#854F0B', high: '#993C1D', critical: '#A32D2D'
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<any[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [editProject, setEditProject] = useState<any>(null)
  const [filterDept, setFilterDept] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [profile, setProfile] = useState<any>(null)
  const [contracts, setContracts] = useState<Record<string, ProjectContract>>({})
  const supabase = createClient()

  useEffect(() => { load() }, [])

  async function deleteProject(id: string) {
    if (!confirm('Delete this project and all its tasks? This cannot be undone.')) return
    const res = await fetch('/api/projects/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: id }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      alert('Delete failed: ' + (err.error || 'Unknown error'))
      return
    }
    setProjects(prev => prev.filter((p: any) => p.id !== id))
  }

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    const [{ data: projs }, { data: depts }, { data: prof }, { data: money }] = await Promise.all([
      supabase.from('projects').select(`
        *, department:departments(*), owner:profiles!owner_id(full_name, id),
        tasks(id, status)
      `).order('created_at', { ascending: false }),
      supabase.from('departments').select('*').order('name'),
      user ? supabase.from('profiles').select('id, role').eq('id', user.id).single() : Promise.resolve({ data: null }),
      // Returns rows only for admins and managers; everyone else gets an empty list.
      supabase.from('project_contracts').select('*'),
    ])
    setProjects(projs || [])
    setDepartments(depts || [])
    setProfile(prof)
    setContracts(Object.fromEntries((money || []).map((c: any) => [c.project_id, c])))
    setLoading(false)
  }

  const isManagement = profile?.role === 'admin' || profile?.role === 'manager'
  const filtered = projects.filter(p =>
    (!filterDept || p.department_id === filterDept) &&
    (!filterStatus || p.status === filterStatus)
  )

  if (loading) return <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>Loading...</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0 }}>Projects</h1>
          <p style={{ color: '#888', fontSize: '13px', marginTop: '4px' }}>
            {filtered.length} project{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button onClick={() => setShowNew(true)} style={{
          padding: '9px 18px', background: '#FFCB1A', border: 'none',
          borderRadius: '8px', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
          color: '#000', letterSpacing: '0.03em'
        }}>+ New Project</button>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <select value={filterDept} onChange={e => setFilterDept(e.target.value)}
          style={{ padding: '7px 12px', border: '0.5px solid #E8E6E3', borderRadius: '8px',
            fontSize: '13px', background: '#fff', color: '#1A1A1A' }}>
          <option value="">All departments</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          style={{ padding: '7px 12px', border: '0.5px solid #E8E6E3', borderRadius: '8px',
            fontSize: '13px', background: '#fff', color: '#1A1A1A' }}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {/* Projects grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))', gap: '16px' }}>
        {filtered.map(project => {
          const taskCount = project.tasks?.length || 0
          const doneCount = project.tasks?.filter((t: any) => t.status === 'done').length || 0
          const [bgColor, textColor] = STATUS_COLORS[project.status] || ['#F5F4F1', '#505151']
          const isOverdue = project.deadline && new Date(project.deadline) < new Date() && project.status !== 'completed'

          return (
            <div key={project.id} style={{ position: 'relative' }}>
            {isManagement && (
              <div style={{ position: 'absolute', top: '12px', right: '12px', zIndex: 2, display: 'flex', gap: '4px' }}>
                <button onClick={e => { e.preventDefault(); setEditProject(project); }}
                  style={{ padding: '4px 8px', background: 'rgba(255,255,255,0.9)', border: '0.5px solid #E8E6E3', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', color: '#505151', fontWeight: 500 }}>Edit</button>
                <button onClick={e => { e.preventDefault(); deleteProject(project.id); }}
                  style={{ padding: '4px 8px', background: 'rgba(255,255,255,0.9)', border: '0.5px solid #E8E6E3', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', color: '#EF4444', fontWeight: 500 }}>Delete</button>
              </div>
            )}
            <Link key={project.id} href={`/dashboard/projects/${project.id}`}
              style={{ textDecoration: 'none' }}>
              <div style={{
                background: '#fff', borderRadius: '12px', border: '0.5px solid #E8E6E3',
                overflow: 'hidden', transition: 'all 0.15s', cursor: 'pointer'
              }}
                onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = '#FFCB1A'; el.style.transform = 'translateY(-1px)' }}
                onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = '#E8E6E3'; el.style.transform = 'none' }}>
                {/* Top color strip based on department */}
                <div style={{ height: '4px', background: project.department?.color || '#FFCB1A' }} />
                <div style={{ padding: '18px 20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#1A1A1A', margin: 0, flex: 1, paddingRight: '12px' }}>
                      {project.name}
                    </h3>
                    <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 500,
                      background: bgColor, color: textColor, whiteSpace: 'nowrap' }}>
                      {STATUS_LABELS[project.status]}
                    </span>
                  </div>

                  {project.client && (
                    <div style={{ fontSize: '12px', color: '#888', marginBottom: '4px' }}>
                      Client: {project.client}
                    </div>
                  )}
                  {project.location && (
                    <div style={{ fontSize: '12px', color: '#888', marginBottom: '4px' }}>
                      {project.location}
                    </div>
                  )}
                  {isManagement && contracts[project.id]?.contract_value != null && (
                    <div style={{ fontSize: '12px', color: '#1A1A1A', fontWeight: 600, marginBottom: '4px' }}>
                      {formatMoney(contracts[project.id].contract_value, contracts[project.id].currency)}
                    </div>
                  )}
                  {project.department && (
                    <div style={{ fontSize: '12px', color: '#888', marginBottom: '12px' }}>
                      {project.department.name}
                    </div>
                  )}

                  {/* Progress */}
                  <div style={{ marginBottom: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', color: '#888' }}>{doneCount}/{taskCount} tasks</span>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: '#1A1A1A' }}>{project.progress}%</span>
                    </div>
                    <div style={{ height: '6px', background: '#F0EEEB', borderRadius: '3px', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%', borderRadius: '3px',
                        background: project.progress === 100 ? '#1D9E75' : '#FFCB1A',
                        width: `${project.progress}%`
                      }} />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{
                      padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 500,
                      background: `${PRIORITY_COLORS[project.priority]}15`,
                      color: PRIORITY_COLORS[project.priority]
                    }}>{project.priority}</span>
                    {project.deadline && (
                      <span style={{ fontSize: '12px', color: isOverdue ? '#A32D2D' : '#888', fontWeight: isOverdue ? 600 : 400 }}>
                        {isOverdue ? '⚠ ' : ''}Handover {format(new Date(project.deadline), 'MMM d, yyyy')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Link>
            </div>
          )
        })}
        {filtered.length === 0 && (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '60px', color: '#B4B4B5' }}>
            No projects found. <button onClick={() => setShowNew(true)}
              style={{ background: 'none', border: 'none', color: '#FFCB1A', cursor: 'pointer', fontSize: 'inherit' }}>
              Create the first one →
            </button>
          </div>
        )}
      </div>

      {/* New / edit project */}
      {(showNew || editProject) && <ProjectFormModal
        project={editProject || undefined}
        contract={editProject ? contracts[editProject.id] : null}
        departments={departments}
        isManagement={isManagement}
        onClose={() => { setShowNew(false); setEditProject(null) }}
        onSaved={() => { setShowNew(false); setEditProject(null); load() }}
      />}
    </div>
  )
}

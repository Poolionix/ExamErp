import React, { useState, useEffect, useRef } from 'react';
import { getMaterials, createMaterial } from '../services/api';

export default function MaterialsView() {
  const [activeTab, setActiveTab] = useState('All courses');
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef(null);

  useEffect(() => {
    getMaterials()
      .then((data) => {
        const formattedMaterials = data.map((item) => ({
          id: item.materialId,
          code: item.courseCode || 'FILE',
          name: item.fileName,
          date: item.uploadedAt ? item.uploadedAt.substring(0, 10) : '2026-06-01',
          material: `${(item.fileType || 'file').toUpperCase()} • ${item.fileSize ? Math.round(item.fileSize / 1024) + ' KB' : 'File'}`,
          confidence: 50,
          status: 'In progress',
          statusClass: 'status-in-progress'
        }));
        setMaterials(formattedMaterials);
        setLoading(false);
      })
      .catch((error) => {
        console.error('Error fetching materials:', error);
        setLoading(false);
      });
  }, []);

  const handleButtonClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileSelected = async (e) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const uploadedFile = files[0];
      const fileName = uploadedFile.name;
      const fileExtension = uploadedFile.name.split('.').pop() || 'file';
      const fileSize = uploadedFile.size;

      const newMaterialPayload = {
        fileName: fileName,
        fileType: fileExtension,
        fileSize: fileSize
      };

      try {
        const savedMaterial = await createMaterial(newMaterialPayload);
        
        const newMaterialItem = {
          id: savedMaterial.materialId || Date.now(),
          code: savedMaterial.courseCode || 'FILE',
          name: savedMaterial.fileName,
          date: '2026-06-01',
          material: `${(savedMaterial.fileType || 'file').toUpperCase()} • ${Math.round(savedMaterial.fileSize / 1024)} KB`,
          confidence: 50,
          status: 'In progress',
          statusClass: 'status-in-progress'
        };

        setMaterials([newMaterialItem, ...materials]);
      } catch (error) {
        console.error('Error saving material:', error);
        alert('Failed to save file to database.');
      }
    }
  };

  const filteredMaterials = materials;

  return (
    <div className="materials-view-wrapper">
      <style>{`
        .materials-view-wrapper { width: 100%; max-width: 100%; box-sizing: border-box; display: flex; flex-direction: column; }
        .materials-container { width: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0; box-sizing: border-box; }
        .materials-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2rem; width: 100%; }
        .materials-kicker { font-size: 0.75rem; font-weight: 700; color: #4f46e5; letter-spacing: 0.05em; text-transform: uppercase; }
        .materials-title { font-size: 2rem; font-weight: 700; color: #0f172a; margin: 0.2rem 0; letter-spacing: -0.015em; }
        .materials-subtitle { font-size: 0.925rem; color: #64748b; margin: 0; font-weight: 400; }
        .add-material-btn { background-color: #4f46e5; color: #ffffff; border: none; padding: 0.75rem 1.35rem; border-radius: 10px; font-weight: 600; font-size: 0.9rem; cursor: pointer; white-space: nowrap; }
        .materials-card { background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 2rem 2.5rem; width: 100% !important; max-width: 100% !important; box-sizing: border-box; }
        .materials-filter-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; width: 100%; }
        .filter-pills-group { display: flex; gap: 10px; }
        .filter-pill { background-color: #f8fafc; color: #64748b; border: none; padding: 0.45rem 1.15rem; border-radius: 8px; font-size: 0.85rem; font-weight: 600; cursor: pointer; }
        .filter-pill.active { background-color: #eef2ff; color: #4f46e5; }
        .topics-count-text { font-size: 0.85rem; color: #94a3b8; font-weight: 500; white-space: nowrap; }
        .materials-table-wrapper { width: 100%; display: flex; flex-direction: column; }
        .materials-table-head { display: grid; grid-template-columns: 2fr 1.5fr 2.5fr 1fr; padding-bottom: 1.25rem; border-bottom: 1px solid #f1f5f9; font-size: 0.75rem; font-weight: 700; color: #94a3b8; letter-spacing: 0.05em; text-transform: uppercase; }
        .materials-table-row { display: grid; grid-template-columns: 2fr 1.5fr 2.5fr 1fr; align-items: center; padding: 1.35rem 0; border-bottom: 1px solid #f8fafc; }
        .materials-table-row:last-child { border-bottom: none; }
        .col-topic { display: flex; align-items: center; gap: 14px; }
        .course-code-tag { font-size: 0.75rem; font-weight: 700; color: #4f46e5; background-color: #eef2ff; padding: 4px 10px; border-radius: 6px; }
        .topic-name { font-size: 0.95rem; font-weight: 700; color: #0f172a; }
        .material-text { font-size: 0.9rem; color: #64748b; font-weight: 500; }
        .col-confidence { display: flex; align-items: center; gap: 18px; padding-right: 3rem; }
        .confidence-bar-wrapper { flex: 1; height: 6px; background-color: #e2e8f0; border-radius: 3px; position: relative; display: flex; align-items: center; }
        .confidence-fill { height: 100%; background-color: #4f46e5; border-radius: 3px; }
        .confidence-thumb { position: absolute; width: 14px; height: 14px; background-color: #4f46e5; border-radius: 50%; transform: translateX(-50%); box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.15); }
        .confidence-percentage { font-size: 0.85rem; font-weight: 700; color: #0f172a; min-width: 35px; }
        .col-status { display: flex; justify-content: flex-start; }
        .status-badge { font-size: 0.75rem; font-weight: 600; padding: 6px 14px; border-radius: 6px; width: 100%; max-width: 110px; text-align: center; box-sizing: border-box; }
        .status-in-progress { background-color: #f1f5f9; color: #475569; }
      `}</style>

      <input 
        type="file" 
        ref={fileInputRef} 
        style={{ display: 'none' }} 
        onChange={handleFileSelected} 
        accept=".pdf,.doc,.docx,.txt,.ppt,.pptx"
      />

      <div className="materials-container">
        <div className="materials-header">
          <div>
            <span className="materials-kicker">KNOWLEDGE BASE</span>
            <h1 className="materials-title">Materials & Topics</h1>
            <p className="materials-subtitle">Organize your resources and tell us how confident you feel.</p>
          </div>
          <button 
            className="add-material-btn" 
            onClick={handleButtonClick}
            type="button"
          >
            + Add material
          </button>
        </div>

        <div className="materials-card">
          <div className="materials-filter-row">
            <div className="filter-pills-group">
              <button
                className="filter-pill active"
                type="button"
              >
                All courses
              </button>
            </div>
            <span className="topics-count-text">
              {loading ? 'Loading...' : `${materials.length} materials`}
            </span>
          </div>

          <div className="materials-table-wrapper">
            <div className="materials-table-head">
              <div className="col-topic">TOPIC</div>
              <div className="col-material">MATERIAL</div>
              <div className="col-confidence">CONFIDENCE</div>
              <div className="col-status">STATUS</div>
            </div>

            <div className="materials-table-body">
              {loading ? (
                <p style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Loading data from database...</p>
              ) : filteredMaterials.length === 0 ? (
                <p style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>No materials found in the database.</p>
              ) : (
                filteredMaterials.map((item) => (
                  <div key={item.id} className="materials-table-row">
                    <div className="col-topic">
                      <span className="course-code-tag">{item.code}</span>
                      <span className="topic-name">{item.name}</span>
                    </div>
                    
                    <div className="col-material">
                      <span className="material-text">{item.material}</span>
                    </div>

                    <div className="col-confidence">
                      <div className="confidence-bar-wrapper">
                        <div 
                          className="confidence-fill" 
                          style={{ width: `${item.confidence}%` }}
                        ></div>
                        <div 
                          className="confidence-thumb" 
                          style={{ left: `${item.confidence}%` }}
                        ></div>
                      </div>
                      <span className="confidence-percentage">{item.confidence}%</span>
                    </div>

                    <div className="col-status">
                      <span className="status-badge status-in-progress">
                        {item.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
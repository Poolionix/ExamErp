import React, { useState } from 'react';
import './DiagnosticQuiz.css';

export default function DiagnosticQuizView({ exams, onCompleteQuiz, setCurrentView }) {
  const [viewState, setViewState] = useState('list'); 
  const [selectedTopic, setSelectedTopic] = useState(null);
  
  const [numItems, setNumItems] = useState(5);
  const [difficulty, setDifficulty] = useState('Medium');

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);

  const questions = [
    {
      id: 1,
      question: "Which algorithm guarantees the shortest path in an unweighted graph?",
      options: [
        { key: 'A', text: 'Breadth-first search' },
        { key: 'B', text: 'Depth-first search' },
        { key: 'C', text: "Dijkstra's algorithm" },
        { key: 'D', text: "Kruskal's algorithm" }
      ],
      answer: 'A'
    },
    {
      id: 2,
      question: "What is the time complexity of binary search in a sorted array?",
      options: [
        { key: 'A', text: 'O(n)' },
        { key: 'B', text: 'O(log n)' },
        { key: 'C', text: 'O(n^2)' },
        { key: 'D', text: 'O(1)' }
      ],
      answer: 'B'
    }
  ];

  const handleSelectTopic = (exam) => {
    setSelectedTopic(exam);
    setViewState('config');
  };

  const handleStartQuiz = (e) => {
    e.preventDefault();
    setViewState('active');
    setCurrentQuestionIndex(0);
    setSelectedOption(null);
  };

  const handleNext = () => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex(prev => prev + 1);
      setSelectedOption(null);
    } else {
      alert("Diagnostic quiz completed successfully!");
      setViewState('list');
    }
  };

  if (viewState === 'list') {
    return (
      <div className="quiz-list-container">
        <div className="quiz-list-header">
          <span className="quiz-top-subtitle">DIAGNOSTIC ASSESSMENT</span>
          <h1 className="quiz-title">Find your knowledge gaps</h1>
          <p className="quiz-subtitle">Scroll through your materials and topics below, then select one to configure your diagnostic quiz.</p>
        </div>

        <div className="topics-scroll-list">
          {(!exams || exams.length === 0) ? (
            <p style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>No study materials found. Please add a material first.</p>
          ) : (
            exams.map((ex) => (
              <div 
                key={ex.id || ex.materialId} 
                className="topic-card-item"
                onClick={() => handleSelectTopic(ex)}
              >
                <div className="topic-card-info">
                  <span className="topic-code-badge">{ex.code || ex.courseCode || 'FILE'}</span>
                  <h3 className="topic-name">{ex.name || ex.fileName}</h3>
                  <span className="topic-material-meta">
                    {ex.material ? `${ex.material} • ` : ''}Confidence: {ex.confidence || 50}%
                  </span>
                </div>
                <div className="topic-card-action">
                  <button className="select-topic-btn">Take quiz &rarr;</button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (viewState === 'config') {
    return (
      <div className="quiz-setup-container">
        <div className="quiz-setup-card">
          <div className="quiz-setup-header">
            <span className="quiz-top-subtitle">CONFIGURE QUIZ</span>
            <h1 className="quiz-title">{selectedTopic?.name || selectedTopic?.fileName}</h1>
            <p className="quiz-subtitle">Set your preferred item count and difficulty level for {selectedTopic?.code || selectedTopic?.courseCode || 'this material'}.</p>
          </div>

          <form className="quiz-setup-form" onSubmit={handleStartQuiz}>
            <div className="quiz-input-box">
              <label className="quiz-input-label">Number of Items</label>
              <select 
                className="quiz-select"
                value={numItems}
                onChange={(e) => setNumItems(Number(e.target.value))}
              >
                <option value={5}>5 Items (Quick check)</option>
                <option value={10}>10 Items (Standard)</option>
                <option value={20}>20 Items (Comprehensive)</option>
              </select>
            </div>

            <div className="quiz-input-box">
              <label className="quiz-input-label">Difficulty Level</label>
              <div className="difficulty-btn-group">
                {['Easy', 'Medium', 'Hard'].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`difficulty-btn ${difficulty === lvl ? 'active' : ''}`}
                    onClick={() => setDifficulty(lvl)}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="config-actions">
              <button 
                type="button" 
                className="config-back-btn"
                onClick={() => setViewState('list')}
              >
                &larr; Back to topics
              </button>
              <button type="submit" className="quiz-start-btn">
                Start quiz &rarr;
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const currentQ = questions[currentQuestionIndex];

  return (
    <div className="diagnostic-quiz-container">
      <div className="diagnostic-header-top">
        <div>
          <span className="diagnostic-badge">{selectedTopic?.code || selectedTopic?.courseCode || 'FILE'} {difficulty.toUpperCase()} MODE</span>
          <h1 className="diagnostic-main-title">{selectedTopic?.name || selectedTopic?.fileName}</h1>
          <p className="diagnostic-sub-title">Question {currentQuestionIndex + 1} of {questions.length} • {numItems} Items total</p>
        </div>
        <button className="active-session-pill" onClick={() => setViewState('list')}>Exit session</button>
      </div>

      <div className="quiz-card-box">
        <div className="quiz-progress-bar-container">
          <div 
            className="quiz-progress-fill" 
            style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }}
          ></div>
        </div>

        <div className="question-tag-box">
          <span className="question-number-badge">QUESTION {String(currentQuestionIndex + 1).padStart(2, '0')}</span>
        </div>

        <h3 className="question-text">{currentQ.question}</h3>

        <div className="options-group">
          {currentQ.options.map((opt) => (
            <div 
              key={opt.key}
              className={`option-item ${selectedOption === opt.key ? 'selected' : ''}`}
              onClick={() => setSelectedOption(opt.key)}
            >
              <span className="option-key">{opt.key}</span>
              <span className="option-val">{opt.text}</span>
            </div>
          ))}
        </div>

        <div className="quiz-footer-actions">
          <button className="exit-quiz-link" onClick={() => setViewState('list')}>
            Exit quiz
          </button>
          <button 
            className="next-question-btn" 
            onClick={handleNext}
            disabled={!selectedOption}
          >
            {currentQuestionIndex === questions.length - 1 ? 'Finish quiz →' : 'Next question →'}
          </button>
        </div>
      </div>
    </div>
  );
}
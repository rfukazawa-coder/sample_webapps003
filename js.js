// ==========================================
// 初期設定
// ==========================================
const MODEL_NAME = 'gemini-2.5-flash';

// DOM要素の取得
const fileInput = document.getElementById('audio-file');
const lectureNameInput = document.getElementById('lecture-name');
const executeBtn = document.getElementById('execute-btn');
const fileStatus = document.getElementById('file-status'); // ファイル名表示エリア
const resultSection = document.getElementById('result-section');
const copyBtns = document.querySelectorAll('.copy-btn-gemini');

// モーダル関連のDOM要素
const settingsBtn = document.getElementById('settings-btn');
const apiModal = document.getElementById('api-modal');
const apiKeyInput = document.getElementById('api-key-input');
const saveKeyBtn = document.getElementById('save-key-btn');
const closeModalBtn = document.getElementById('close-modal-btn');

// ==========================================
// 1. APIキーの管理 (localStorage)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    const savedKey = localStorage.getItem('gemini_api_key');
    if (!savedKey) openModal();
});

settingsBtn.addEventListener('click', () => {
    apiKeyInput.value = localStorage.getItem('gemini_api_key') || '';
    openModal();
});

saveKeyBtn.addEventListener('click', () => {
    const key = apiKeyInput.value.trim();
    if (key) {
        localStorage.setItem('gemini_api_key', key);
        closeModal();
    } else {
        alert('APIキーを入力してください。');
    }
});

closeModalBtn.addEventListener('click', () => {
    if (!localStorage.getItem('gemini_api_key')) {
        alert('APIキーが設定されていないとアプリを利用できません。');
        return;
    }
    closeModal();
});

function openModal() { apiModal.classList.remove('hidden'); }
function closeModal() { apiModal.classList.add('hidden'); }

// ==========================================
// 2. ファイル選択時のUI更新
// ==========================================
fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        fileStatus.innerHTML = `選択中: <strong>${file.name}</strong> (${sizeMB} MB)`;
        fileStatus.classList.remove('hidden');
    } else {
        fileStatus.innerHTML = ``;
        fileStatus.classList.add('hidden');
    }
});

// ==========================================
// 3. Files API: ファイルのアップロード
// ==========================================
async function uploadFileToGemini(file, apiKey) {
    const uploadUrl = `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`;
    
    const headers = {
        'X-Goog-Upload-Command': 'start, upload, finalize',
        'X-Goog-Upload-Header-Content-Length': file.size.toString(),
        'X-Goog-Upload-Header-Content-Type': file.type,
        'Content-Type': file.type
    };

    const response = await fetch(uploadUrl, {
        method: 'POST',
        headers: headers,
        body: file
    });

    if (!response.ok) throw new Error(`アップロード失敗 (${response.status})`);
    const data = await response.json();
    return data.file;
}

// ==========================================
// 4. Files API: 処理完了の待機（ポーリング）
// ==========================================
async function waitForFileProcessing(fileName, apiKey) {
    const checkUrl = `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`;
    
    for (let i = 0; i < 30; i++) { // 最大2分半待機
        const response = await fetch(checkUrl);
        if (!response.ok) throw new Error('ファイル状態確認失敗');
        const data = await response.json();
        
        if (data.state === 'ACTIVE') return true;
        if (data.state === 'FAILED') throw new Error('Google側での音声処理に失敗');
        
        await new Promise(resolve => setTimeout(resolve, 5000)); // 5秒待つ
    }
    throw new Error('解析がタイムアウトしました');
}

// ==========================================
// 5. 実行ボタンのメイン処理
// ==========================================
executeBtn.addEventListener('click', async () => {
    const apiKey = localStorage.getItem('gemini_api_key');
    if (!apiKey) { openModal(); return; }

    const file = fileInput.files[0];
    const lectureName = lectureNameInput.value.trim() || '名称未設定講義';

    if (!file) { alert('音声ファイルを選択してください。'); return; }

    // UIを処理中に変更
    executeBtn.disabled = true;
    resultSection.classList.remove('hidden'); // 結果エリアを表示
    // 結果カード内をキラキラ風ローディングテキストに
    document.getElementById('result-points').innerHTML = '<p class="placeholder-text-gemini">✦ 思考中... ✦</p>';
    document.getElementById('result-summary').innerHTML = '<p class="placeholder-text-gemini">✦ 音声を解析中... ✦</p>';
    document.getElementById('result-transcript').innerHTML = '<p class="placeholder-text-gemini">✦ 文字を起こしています... ✦</p>';

    try {
        // Step 1: アップロード
        executeBtn.textContent = 'アタッチ中...';
        const fileInfo = await uploadFileToGemini(file, apiKey);

        // Step 2: 待機
        executeBtn.textContent = '解析中...';
        await waitForFileProcessing(fileInfo.name, apiKey);

        // Step 3: 生成
        executeBtn.textContent = '生成中...';
        const resultJson = await callGeminiGenerateAPI(lectureName, fileInfo, apiKey);

        // 結果を反映
        document.getElementById('result-points').innerHTML = `<ul style="padding-left: 20px;">${resultJson.points}</ul>`;
        document.getElementById('result-summary').innerHTML = `<p>${resultJson.summary}</p>`;
        document.getElementById('result-transcript').innerHTML = `<p>${resultJson.transcript}</p>`;

    } catch (error) {
        console.error(error);
        alert('エラー: ' + error.message);
        document.querySelectorAll('.result-content-gemini').forEach(el => {
            el.innerHTML = '<p class="placeholder-text-gemini" style="color:red;">エラーが発生しました</p>';
        });
    } finally {
        executeBtn.textContent = '生成'; // 元に戻す
        executeBtn.disabled = false;
    }
});

// ==========================================
// 6. Gemini API コンテンツ生成処理
// ==========================================
async function callGeminiGenerateAPI(lectureName, fileInfo, apiKey) {
    const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent?key=${apiKey}`;
    
    // プロンプト（指示語）
    const prompt = `
    あなたは優秀な助手です。添付された講義音声ファイルを正確に解析し、以下の構造でJSON出力してください。
    【講義名】: ${lectureName}
    
    【JSONフォーマット】
    {
      "points": "<li>最重要な要点1</li><li>最重要な要点2</li><li>最重要な要点3</li>",
      "summary": "講義全体のわかりやすい要約文です。（200〜400文字）",
      "transcript": "音声の正確な文字起こし全文です..."
    }
    `;

    const requestBody = {
        contents: [{
            parts: [
                { text: prompt },
                { fileData: { mimeType: fileInfo.mimeType, fileUri: fileInfo.uri } }
            ]
        }],
        generationConfig: { responseMimeType: "application/json" } // JSONで返す
    };

    const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
    });

    if (!response.ok) throw new Error(`生成エラー (${response.status})`);
    const data = await response.json();
    return JSON.parse(data.candidates[0].content.parts[0].text);
}

// ==========================================
// 7. コピーボタンの処理
// ==========================================
copyBtns.forEach((btn, index) => {
    btn.addEventListener('click', () => {
        // コピー対象の内容IDを特定
        const targetIds = ['result-points', 'result-summary', 'result-transcript'];
        const targetEl = document.getElementById(targetIds[index]);
        let textToCopy = targetEl.innerText;
        
        // 要点（インデックス0）の場合、箇条書き（・）を追加
        if (index === 0) {
            const listItems = targetEl.querySelectorAll('li');
            if (listItems.length > 0) {
                textToCopy = Array.from(listItems).map(li => '・' + li.innerText).join('\n');
            }
        }
        
        // クリップボードにコピー
        navigator.clipboard.writeText(textToCopy).then(() => {
            // アイコンの色を変える演出
            btn.classList.add('copied');
            // 2秒後に元に戻す
            setTimeout(() => btn.classList.remove('copied'), 2000);
        });
    });
});
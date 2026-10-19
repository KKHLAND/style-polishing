// Google Workspace REST API Helpers

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
}

export interface SheetInfo {
  title: string;
  sheetId: number;
}

// 1. Google Drive API
export async function listDriveFiles(token: string): Promise<DriveFile[]> {
  const query = "(mimeType='application/vnd.google-apps.spreadsheet' or mimeType='application/vnd.google-apps.document') and trashed=false";
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime)&pageSize=30`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error?.message || '구글 드라이브 파일 목록을 가져오지 못했습니다.');
  }

  const data = await response.json();
  return data.files || [];
}

// 2. Google Sheets API
export async function getSpreadsheetSheets(token: string, spreadsheetId: string): Promise<SheetInfo[]> {
  const url = `https://www.googleapis.com/sheets/v4/spreadsheets/${spreadsheetId}?fields=sheets(properties(title,sheetId))`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error?.message || '스프레드시트 정보를 가져오지 못했습니다.');
  }

  const data = await response.json();
  return data.sheets?.map((s: any) => ({
    title: s.properties.title,
    sheetId: s.properties.sheetId,
  })) || [];
}

export async function getSpreadsheetValues(
  token: string,
  spreadsheetId: string,
  range: string
): Promise<any[][]> {
  const url = `https://www.googleapis.com/sheets/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error?.message || '시트 데이터를 로드하지 못했습니다.');
  }

  const data = await response.json();
  return data.values || [];
}

export async function updateSpreadsheetValues(
  token: string,
  spreadsheetId: string,
  range: string,
  values: any[][]
): Promise<void> {
  const url = `https://www.googleapis.com/sheets/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`;

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ values }),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error?.message || '스프레드시트 저장에 실패했습니다.');
  }
}

// 3. Google Docs API
export async function readGoogleDoc(token: string, documentId: string): Promise<string> {
  const url = `https://docs.googleapis.com/v1/documents/${documentId}`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error?.message || '구글 문서 내용을 읽어오지 못했습니다.');
  }

  const data = await response.json();
  
  // Extract clean text from the document body
  let text = '';
  if (data.body && data.body.content) {
    for (const element of data.body.content) {
      if (element.paragraph && element.paragraph.elements) {
        for (const run of element.paragraph.elements) {
          if (run.textRun && run.textRun.content) {
            text += run.textRun.content;
          }
        }
      }
    }
  }
  return text;
}

export async function createGoogleDoc(token: string, title: string, content: string): Promise<string> {
  // A. Create the empty document file via Drive API
  const createUrl = 'https://www.googleapis.com/drive/v3/files';
  const createRes = await fetch(createUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: title,
      mimeType: 'application/vnd.google-apps.document',
    }),
  });

  if (!createRes.ok) {
    const errData = await createRes.json().catch(() => ({}));
    throw new Error(errData.error?.message || '구글 문서 생성에 실패했습니다.');
  }

  const fileData = await createRes.json();
  const documentId = fileData.id;

  // B. Write content using Docs BatchUpdate API
  const updateUrl = `https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`;
  const updateRes = await fetch(updateUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: [
        {
          insertText: {
            text: content,
            location: { index: 1 },
          },
        },
      ],
    }),
  });

  if (!updateRes.ok) {
    const errData = await updateRes.json().catch(() => ({}));
    throw new Error(errData.error?.message || '새 문서의 콘텐츠 제어에 실패했습니다.');
  }

  return documentId;
}

// 4. Google Slides API
export async function createGoogleSlides(
  token: string,
  title: string,
  slidesData: { name: string; originalText: string; revisedText: string }[]
): Promise<string> {
  // A. Create empty presentation via GDrive
  const createUrl = 'https://www.googleapis.com/drive/v3/files';
  const createRes = await fetch(createUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: title,
      mimeType: 'application/vnd.google-apps.presentation',
    }),
  });

  if (!createRes.ok) {
    const errData = await createRes.json().catch(() => ({}));
    throw new Error(errData.error?.message || '구글 프레젠테이션 프리셋 생성에 실패했습니다.');
  }

  const fileData = await createRes.json();
  const presentationId = fileData.id;

  // B. Structure Slides using Presentation batchUpdate
  const updateUrl = `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`;
  
  const requests: any[] = [];

  // Update Title Slide elements (first slide has elements by default - let's replace or add new slides)
  // Let's create an elegant custom slide for each student
  slidesData.forEach((student, index) => {
    const slideId = `slide_student_${index}`;
    // Create new slide
    requests.push({
      createSlide: {
        objectId: slideId,
        slideLayoutReference: {
          predefinedLayout: 'TITLE_AND_BODY',
        },
      },
    });

    // We can populate Title & Body using slide update requests
    // First, let's add a beautifully styled Title (Student Name + Header)
    const titleBoxId = `title_${index}`;
    requests.push({
      createShape: {
        objectId: titleBoxId,
        shapeType: 'RECTANGLE',
        elementProperties: {
          pageObjectId: slideId,
          size: {
            width: { magnitude: 7000000, unit: 'EMU' },
            height: { magnitude: 800000, unit: 'EMU' },
          },
          transform: {
            scaleX: 1,
            scaleY: 1,
            translateX: 1000000,
            translateY: 500000,
            unit: 'EMU',
          },
        },
      },
    });

    // Add student name title text
    requests.push({
      insertText: {
        objectId: titleBoxId,
        text: `🎓 [EduFilter] ${student.name || `학생 ${index + 1}`} - 생활기록부 윤문 결과`,
      },
    });

    // Format Title text
    requests.push({
      updateTextStyle: {
        objectId: titleBoxId,
        style: {
          fontSize: { magnitude: 20, unit: 'PT' },
          bold: true,
          foregroundColor: {
            opaqueColor: { rgbColor: { red: 0.17, green: 0.48, blue: 0.89 } }, // #2D7CE4
          },
        },
        fields: 'fontSize,bold,foregroundColor',
      },
    });

    // Create Draft Text Box
    const draftBoxId = `draft_${index}`;
    requests.push({
      createShape: {
        objectId: draftBoxId,
        shapeType: 'ROUNDED_RECTANGLE',
        elementProperties: {
          pageObjectId: slideId,
          size: {
            width: { magnitude: 4000000, unit: 'EMU' },
            height: { magnitude: 3500000, unit: 'EMU' },
          },
          transform: {
            scaleX: 1,
            scaleY: 1,
            translateX: 500000,
            translateY: 1600000,
            unit: 'EMU',
          },
        },
      },
    });

    requests.push({
      insertText: {
        objectId: draftBoxId,
        text: `✏️ 원본 초안\n\n${student.originalText || '(내용 없음)'}`,
      },
    });

    requests.push({
      updateTextStyle: {
        objectId: draftBoxId,
        style: {
          fontSize: { magnitude: 11, unit: 'PT' },
        },
        fields: 'fontSize',
      },
    });

    // Create Refined Text Box
    const refinedBoxId = `refined_${index}`;
    requests.push({
      createShape: {
        objectId: refinedBoxId,
        shapeType: 'ROUNDED_RECTANGLE',
        elementProperties: {
          pageObjectId: slideId,
          size: {
            width: { magnitude: 4000000, unit: 'EMU' },
            height: { magnitude: 3500000, unit: 'EMU' },
          },
          transform: {
            scaleX: 1,
            scaleY: 1,
            translateX: 4800000,
            translateY: 1600000,
            unit: 'EMU',
          },
        },
      },
    });

    requests.push({
      insertText: {
        objectId: refinedBoxId,
        text: `✨ AI 윤문 완료\n\n${student.revisedText || '(윤문 결과 없음)'}`,
      },
    });

    requests.push({
      updateTextStyle: {
        objectId: refinedBoxId,
        style: {
          fontSize: { magnitude: 11, unit: 'PT' },
          bold: true,
        },
        fields: 'fontSize,bold',
      },
    });
  });

  // Execute batchUpdate
  const resUpdate = await fetch(updateUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
  });

  if (!resUpdate.ok) {
    const errData = await resUpdate.json().catch(() => ({}));
    throw new Error(errData.error?.message || '구글 프레젠테이션 슬라이드 구축에 실패했습니다.');
  }

  return presentationId;
}

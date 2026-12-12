export type RiffanDriveFolderKind = 'goals' | 'match_recaps' | 'movie_recaps';

export interface DriveLibraryItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  createdTime?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  parentFolderName?: string;
  folderKind: RiffanDriveFolderKind;
}

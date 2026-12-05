export const fixFilename = (filename: string): string => {
  if (filename.indexOf('.') === 0) {
    return '[.]' + filename.substring(1);
  }

  return filename;
};

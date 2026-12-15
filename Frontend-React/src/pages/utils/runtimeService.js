export async function fetchRuntime() {

  const url = '/api/simulation-runtime';

  console.log(
    '[Runtime API] GET',
    url
  );

  const response =
    await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json'
      }
    });

  if (!response.ok) {
    throw new Error(
      `Runtime API HTTP ${response.status}`
    );
  }

  const data =
    await response.json();

  console.log(
    '[Runtime API] Response',
    data
  );

  return data;
}
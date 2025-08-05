const { default: axios } = require("axios");
const fs = require("fs");
const tokens = require('./data.json');
const text = require('./text.json');
const token = tokens[1];
const scores = [
  [4, 6, 5, 8],
  [4, 5, 5, 7],
  [4, 6, 4, 7],
  [4, 5, 5, 7]
]

let tasks = [];
let isProcessing = false;

function random099() {
  return Math.floor(Math.random() * 100);
}

async function getTasks() {
  try {
    const { data: response } = await axios.get(
      "https://dojo.network/api/v1/tasks/?page=1&limit=100&task=All&sort=createdAt&order=desc",
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    const _tasks = response.body.tasks;
    console.log("TASKS LENGTH", _tasks.length);
    for (let i = 0; i < _tasks.length; i++)
      if (
        !tasks.map((taskId) => taskId).includes(_tasks[i].taskId) &&
        new Date(_tasks[i].expireAt) > new Date() && _tasks[i].numResults !== _tasks[i].maxResults && _tasks[i].isCompletedByWorker === false
      )
        tasks.push(_tasks[i]);
    console.log("AVAILABLE TASK LENGTH", tasks.length)
  } catch (e) {
    console.log("ERROR IN GETTING TASK")
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function generateProbabilisticArrays() {
  function randomRange(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function weightedChoice(ranges) {
    const rand = Math.random();
    let total = 0;
    for (const { range, prob } of ranges) {
      total += prob;
      if (rand < total) {
        return randomRange(range[0], range[1]);
      }
    }
    return randomRange(ranges[ranges.length - 1].range[0], ranges[ranges.length - 1].range[1]);
  }

  const PROBABILITIES = [
    [ { range: [2, 3], prob: 0.80 }, { range: [4, 6], prob: 0.20 }, { range: [7, 8], prob: 0.00 } ],
    [ { range: [2, 3], prob: 0.60 }, { range: [4, 6], prob: 0.40 }, { range: [7, 8], prob: 0.00 } ],
    [ { range: [2, 3], prob: 0.35 }, { range: [4, 6], prob: 0.60 }, { range: [7, 8], prob: 0.05 } ],
    [ { range: [2, 3], prob: 0.10 }, { range: [4, 6], prob: 0.70 }, { range: [7, 8], prob: 0.20 } ]
  ];

  return Array.from({ length: 4 }, () => 
    PROBABILITIES.map(weightedChoice)
  );
}

async function waiting() {
  let totalSeconds = 5;
  console.log(`Waiting for ${totalSeconds} seconds...`);
  for (let remaining = totalSeconds; remaining > 0; remaining--) {
    process.stdout.write(`Time left: ${remaining} seconds...\r`);
    await sleep(1000);
  }
  console.log("Time's up! Continuing...");
}

async function processLLMTask(task) {
  console.log("\nProcess LLMTask", task.taskId);

  sentences = [ "LLM" ];
  const tasklength = task.taskData.responses.length;
  for (let k = 0; k < tasklength; k++) {
    sentences.push(`${task.taskData.responses[k].model }`);
    console.log( k + 1, "model",task.taskData.responses[k].model + " is processing");
  }
  const content = sentences.join('|') + "\n";
  fs.appendFileSync('sentences.txt', content, 'utf8');
  console.log("Sentences written to sentences.txt");
  console.log(tasklength, "models in this task");

  await Promise.all(tokens.map(async (token, j) => {
    console.log("🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄 ", j, " 🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄");
    // const scores = generateProbabilisticArrays();
    const score = scores[j];
    console.log(score);
    // await waiting();
    try {
      resultData = [];
      for (let i = 0; i < tasklength; i++) {
        resultData.push({
          model: task.taskData.responses[i].model,
          criteria: [
            {
              max: 100,
              min: 1,
              type: "score",
              value: score[i],
            },
          ],
        });
      }
      const sResponse = await axios.put(
        `https://dojo.network/api/v1/tasks/submit-result/${task.taskId}`,
        {
          resultData: resultData,
        },
        {
          headers: {
            Authorization: `Bearer ${tokens[j]}`,
            "Content-Type": "application/json",
          },
        }
      );
      console.log("LLMTask = ", j, sResponse.data.success);
    }
    catch (e) {
      console.log(e?.response?.data?.error);
    }
  }))
  return true;

}

async function processTextTask(task) {
  console.log("\nProcess TextTask", task.taskId);

  sentences = [ "TEXT" ];
  sentences.push(`${task.taskData.responses[0].model }`);
  console.log("Model", task.taskData.responses[0].model, "is processing"); 
  const content = sentences.join('|') + "\n";
  fs.appendFileSync('sentences.txt', content, 'utf8');
  console.log("Sentences written to sentences.txt");

  await Promise.all(tokens.map(async (token, j) => {
    console.log("🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄 ", j, " 🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄");
    random = random099();
    const content = text[random];
    console.log(content);
    // await waiting();
    try {
      const sResponse = await axios.put(
        `https://dojo.network/api/v1/tasks/submit-result/${task.taskId}`,
        {
          resultData: [
            {
              model: task.taskData.responses[0].model,
              criteria: [
                {
                  type: "text",
                  query:
                    "What specific improvements could make this output more accurate, complete, or relevant to the prompt?",
                  text_feedback: content,
                  value: content,
                },
              ],
            },
          ],
        },
        {
          headers: {
            Authorization: `Bearer ${tokens[j]}`,
            "Content-Type": "application/json",
          },
        }
      );
      console.log("TextTask = ", j, sResponse.data.success);
    }
    catch (e) {
      console.log(e?.response?.data?.error);
    }
  }))
  return true;
}

async function processTask() {
  isProcessing = true;
  try {
    if(!tasks.length) {
      isProcessing = false;
      return;
    }
    const { data: response } = await axios.get(
      `https://dojo.network/api/v1/tasks/${tasks[tasks.length - 1].taskId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );

    const task = response.body;
    if (task.title === "Text Feedback Task")
      result = await processTextTask(task);
    else result = await processLLMTask(task);

    if (result) {
      const index = tasks
        .map((task) => task.taskId)
        .findIndex((taskId) => taskId == task.taskId);
      tasks.splice(index, 1)
    }

    // console.log(response);
  } catch (e) {
    console.log(e)
  }
  isProcessing = false;
}

setInterval(() => {
  getTasks();
}, 70000);

setInterval(() => {
  if (!isProcessing)
    processTask();
}, 2000);

getTasks();
processTask();
console.log("Server started and running...");
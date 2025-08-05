// Function to generate many human-like variations of a base score array
function generateHumanLikeScores(baseArray, total = 100) {
    const minScore = 0;
    const maxScore = 10;
    const results = [];

    for (let i = 0; i < total; i++) {
        // Create a variation based on the base array
        const variation = baseArray.map(score => {
            const shift = Math.random(); // random number between 0 and 1

            if (shift < 0.2) {
                // 20% chance to decrease score by 1
                return Math.max(minScore, score - 1);
            } else if (shift < 0.4) {
                // 20% chance to increase score by 1
                return Math.min(maxScore, score + 1);
            } else {
                // 60% chance to leave the score unchanged
                return score;
            }
        });

        // Optional: 10% chance to randomly reorder the scores (simulating confusion or alternate focus)
        if (Math.random() < 0.1) {
            variation.sort(() => Math.random() - 0.5);
        }

        results.push(variation);
    }

    return results;
}

// Function to randomly pick N arrays from a list
function pickRandomN(arrays, n = 4) {
    // Shuffle a copy of the array
    const shuffled = arrays.slice().sort(() => 0.5 - Math.random());
    // Take first N elements
    return shuffled.slice(0, n);
}
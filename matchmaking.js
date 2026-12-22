// No guest account or region is ever assigned to a computer opponent.
const searchMs = 5000
const introMs = 3000
const computerNames = [
 'Aarav', 'Aditi', 'Arjun', 'Avni', 'Dev', 'Farah', 'Harpreet', 'Ishaan',
 'Kabir', 'Kavya', 'Meera', 'Neha', 'Nikhil', 'Priya', 'Rohan', 'Zoya'
]
function computerOpponent() {
 const name = computerNames[Math.floor(Math.random() * computerNames.length)]
 return {id:null, identity:{name, avatar:Math.floor(Math.random()*8), computer:true}}
}
module.exports={searchMs,introMs,computerOpponent}
